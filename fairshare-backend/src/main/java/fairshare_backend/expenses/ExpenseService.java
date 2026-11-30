package fairshare_backend.expenses;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import fairshare_backend.households.HouseholdService;

@Service
public class ExpenseService {

    private static final String WITH_SHARES = """
            select e.*, s.user_id, s.amount_cents as share_cents,
                case when s.user_id = e.payer_user_id then 0
                    else s.amount_cents - coalesce((
                        select sum(p.amount_cents) from public.expense_payments p
                        where p.expense_id = s.expense_id and p.user_id = s.user_id
                    ), 0)
                end as outstanding_cents
            from selected_expenses e
            join public.expense_shares s on s.expense_id = e.id
            """;
    private static final String EXPENSE_ORDER = """
            order by e.spent_on desc, e.created_at desc, e.id desc, s.user_id
            """;

    private final JdbcTemplate jdbc;
    private final HouseholdService households;

    public ExpenseService(JdbcTemplate jdbc, HouseholdService households) {
        this.jdbc = jdbc;
        this.households = households;
    }

    @Transactional
    public ExpenseResponse create(UUID householdId, UUID payerId, CreateExpenseRequest request) {
        var household = households.getForUser(householdId, payerId);
        String description = request.description().strip();
        if (description.isBlank() || description.indexOf('\0') >= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid expense description");
        }
        Instant now = Instant.now();
        LocalDate spentOn = request.spentOn() == null ? LocalDate.ofInstant(now, ZoneOffset.UTC) : request.spentOn();
        if (spentOn.getYear() < 1 || spentOn.getYear() > 9999) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Expense date must have a year between 1 and 9999");
        }

        long totalCents = toCents(request.amount());
        if (request.shares() != null && request.participants() != null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose participants or explicit shares");
        }
        var shares = request.participants() == null
                ? split(totalCents, household.memberUserIds(), request.shares())
                : splitByWeight(totalCents, household.memberUserIds(), request.participants());
        UUID expenseId = UUID.randomUUID();
        jdbc.update("""
                insert into public.expenses
                    (id, household_id, payer_user_id, description, amount_cents, spent_on, created_at)
                values (?, ?, ?, ?, ?, ?, ?)
                """, expenseId, householdId, payerId, description, totalCents, spentOn, Timestamp.from(now));
        jdbc.batchUpdate("""
                insert into public.expense_shares (expense_id, user_id, amount_cents)
                values (?, ?, ?)
                """, shares.entrySet().stream().map(share ->
                new Object[] {expenseId, share.getKey(), share.getValue()}).toList());
        return find(householdId, expenseId);
    }

    @Transactional(readOnly = true)
    public List<ExpenseResponse> list(UUID householdId, UUID userId, int limit, int offset) {
        households.getForUser(householdId, userId);
        validatePage(limit, offset);
        return jdbc.query("""
                with selected_expenses as (
                    select * from public.expenses
                    where household_id = ?
                    order by spent_on desc, created_at desc, id desc
                    limit ? offset ?
                )
                """ + WITH_SHARES + EXPENSE_ORDER, this::readExpenses, householdId, limit, offset);
    }

    @Transactional(readOnly = true)
    public List<MemberBalance> balances(UUID householdId, UUID userId) {
        households.getForUser(householdId, userId);
        return jdbc.query("""
                with selected_expenses as (
                    select * from public.expenses where household_id = ?
                ), outstanding as (
                """ + WITH_SHARES + """
                ), entries as (
                    select user_id, outstanding_cents as owed_by_member, 0 as owed_to_member from outstanding
                    union all
                    select payer_user_id, 0, outstanding_cents from outstanding
                )
                select m.user_id, coalesce(sum(e.owed_by_member), 0) as owes_cents,
                    coalesce(sum(e.owed_to_member), 0) as owed_cents
                from public.household_members m
                left join entries e on e.user_id = m.user_id
                where m.household_id = ?
                group by m.user_id, m.joined_at
                order by m.joined_at, m.user_id
                """, (row, index) -> {
            BigDecimal owes = row.getBigDecimal("owes_cents").movePointLeft(2);
            BigDecimal owed = row.getBigDecimal("owed_cents").movePointLeft(2);
            return new MemberBalance(row.getObject("user_id", UUID.class), owes, owed, owed.subtract(owes));
        }, householdId, householdId);
    }

    public record MemberBalance(UUID userId, BigDecimal owes, BigDecimal owed, BigDecimal net) {}

    @Transactional(readOnly = true)
    public List<OutstandingBill> bills(UUID householdId, UUID userId, int limit, int offset) {
        households.getForUser(householdId, userId);
        validatePage(limit, offset);
        return jdbc.query("""
                with selected_expenses as (
                    select * from public.expenses where household_id = ?
                ), outstanding as (
                """ + WITH_SHARES + """
                    where s.user_id = ? and e.payer_user_id <> s.user_id
                )
                select id, payer_user_id, description, spent_on, share_cents, outstanding_cents
                from outstanding
                where outstanding_cents > 0
                order by spent_on desc, created_at desc, id desc
                limit ? offset ?
                """, (row, index) -> new OutstandingBill(row.getObject("id", UUID.class),
                    row.getObject("payer_user_id", UUID.class), row.getString("description"),
                    row.getObject("spent_on", LocalDate.class), amount(row.getLong("share_cents")),
                    amount(row.getLong("outstanding_cents"))), householdId, userId, limit, offset);
    }

    @Transactional(readOnly = true)
    public List<ActivityEntry> activity(UUID householdId, UUID userId, int limit, int offset) {
        households.getForUser(householdId, userId);
        validatePage(limit, offset);
        return jdbc.query("""
                with selected_expenses as (
                    select id, payer_user_id, description, amount_cents, created_at
                    from public.expenses where household_id = ?
                ), events as (
                    select id as event_id, id as expense_id, 'expense' as kind, payer_user_id as actor_user_id,
                        payer_user_id, description, amount_cents, created_at as occurred_at
                    from selected_expenses
                    union all
                    select p.id, e.id, 'reimbursement', p.user_id, e.payer_user_id,
                        e.description, p.amount_cents, p.recorded_at
                    from public.expense_payments p
                    join selected_expenses e on e.id = p.expense_id
                )
                select * from events
                order by occurred_at desc, expense_id desc, kind desc, actor_user_id desc, event_id desc
                limit ? offset ?
                """, (row, index) -> new ActivityEntry(row.getObject("expense_id", UUID.class), row.getString("kind"),
                    row.getObject("actor_user_id", UUID.class), row.getObject("payer_user_id", UUID.class),
                    row.getString("description"), amount(row.getLong("amount_cents")),
                    row.getTimestamp("occurred_at").toInstant()), householdId, limit, offset);
    }

    public record OutstandingBill(UUID expenseId, UUID payerUserId, String description, LocalDate spentOn,
            BigDecimal shareAmount, BigDecimal outstandingAmount) {}

    public record ActivityEntry(UUID expenseId, String kind, UUID actorUserId, UUID payerUserId,
            String description, BigDecimal amount, Instant occurredAt) {}

    private void validatePage(int limit, int offset) {
        if (limit < 1 || limit > 100 || offset < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Limit must be 1 to 100 and offset must be nonnegative");
        }
    }

    @Transactional(readOnly = true)
    public ExpenseResponse get(UUID householdId, UUID userId, UUID expenseId) {
        households.getForUser(householdId, userId);
        return find(householdId, expenseId);
    }

    @Transactional
    public ExpenseResponse recordPayment(UUID householdId, UUID userId, UUID expenseId, UUID memberId,
            RecordExpensePaymentRequest request) {
        households.getForUser(householdId, userId);
        // Serialize payment validation and insertion for the same expense.
        List<UUID> payers = jdbc.queryForList("""
                select payer_user_id from public.expenses
                where household_id = ? and id = ?
                for update
                """, UUID.class, householdId, expenseId);
        if (payers.isEmpty()) {
            throw expenseNotFound();
        }
        if (!payers.getFirst().equals(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the expense payer can record payments");
        }
        if (userId.equals(memberId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The payer's own share is already covered");
        }

        ExpenseResponse expense = find(householdId, expenseId);
        ExpenseResponse.Share share = expense.shares().stream()
                .filter(candidate -> candidate.userId().equals(memberId))
                .findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Expense share not found"));
        long amountCents = toCents(request.amount());
        List<Long> previousPayment = jdbc.queryForList("""
                select amount_cents from public.expense_payments
                where expense_id = ? and user_id = ? and id = ?
                """, Long.class, expenseId, memberId, request.paymentId());
        if (!previousPayment.isEmpty()) {
            if (previousPayment.getFirst() != amountCents) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Payment ID already used with a different amount");
            }
            return expense;
        }
        if (amountCents > toCents(share.outstandingAmount())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Payment exceeds the outstanding share");
        }
        jdbc.update("""
                insert into public.expense_payments (expense_id, user_id, id, amount_cents)
                values (?, ?, ?, ?)
                """, expenseId, memberId, request.paymentId(), amountCents);
        return find(householdId, expenseId);
    }

    private Map<UUID, Long> split(long totalCents, List<UUID> memberIds, List<CreateExpenseRequest.Share> custom) {
        Map<UUID, Long> shares = new LinkedHashMap<>();
        if (custom == null) {
            long base = totalCents / memberIds.size();
            long remainder = totalCents % memberIds.size();
            for (int index = 0; index < memberIds.size(); index++) {
                shares.put(memberIds.get(index), base + (index < remainder ? 1 : 0));
            }
            return shares;
        }

        var members = new HashSet<>(memberIds);
        long unallocated = totalCents;
        for (var share : custom) {
            if (!members.contains(share.userId())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Shares must belong to household members");
            }
            long shareCents = toCents(share.amount());
            if (shares.putIfAbsent(share.userId(), shareCents) != null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A member may only have one share");
            }
            unallocated -= shareCents;
            if (unallocated < 0) {
                break;
            }
        }
        if (unallocated != 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Shares must add up to the expense amount");
        }
        return shares;
    }

    private Map<UUID, Long> splitByWeight(long totalCents, List<UUID> memberIds,
            List<CreateExpenseRequest.Participant> participants) {
        var members = new HashSet<>(memberIds);
        var weights = new HashMap<UUID, Long>();
        long totalWeight = 0;
        for (var participant : participants) {
            if (!members.contains(participant.userId())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Participants must belong to the household");
            }
            long weight = participant.weight() == null ? 1 : participant.weight().longValueExact();
            if (weights.putIfAbsent(participant.userId(), weight) != null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A participant can only be included once");
            }
            totalWeight += weight;
        }

        Map<UUID, Long> shares = new LinkedHashMap<>();
        var remainders = new ArrayList<SplitRemainder>();
        long leftoverCents = totalCents;
        for (UUID memberId : memberIds) {
            Long weight = weights.get(memberId);
            if (weight == null) continue;
            long weightedCents = totalCents * weight;
            long shareCents = weightedCents / totalWeight;
            shares.put(memberId, shareCents);
            leftoverCents -= shareCents;
            remainders.add(new SplitRemainder(memberId, weightedCents % totalWeight));
        }
        // Give leftover cents to the largest fractional shares, keeping join order for ties.
        remainders.sort(Comparator.comparingLong(SplitRemainder::remainder).reversed());
        for (int index = 0; index < leftoverCents; index++) {
            UUID memberId = remainders.get(index).memberId();
            shares.merge(memberId, 1L, Long::sum);
        }
        return shares;
    }

    private record SplitRemainder(UUID memberId, long remainder) {}

    private ExpenseResponse find(UUID householdId, UUID expenseId) {
        List<ExpenseResponse> results = jdbc.query("""
                with selected_expenses as (
                    select * from public.expenses where household_id = ? and id = ?
                )
                """ + WITH_SHARES + EXPENSE_ORDER, this::readExpenses, householdId, expenseId);
        if (results.isEmpty()) {
            throw expenseNotFound();
        }
        return results.getFirst();
    }

    private List<ExpenseResponse> readExpenses(ResultSet rows) throws SQLException {
        Map<Expense, List<ExpenseResponse.Share>> expenses = new LinkedHashMap<>();
        while (rows.next()) {
            var expense = new Expense(rows.getObject("id", UUID.class), rows.getObject("household_id", UUID.class),
                    rows.getObject("payer_user_id", UUID.class), rows.getString("description"),
                    amount(rows.getLong("amount_cents")), rows.getObject("spent_on", LocalDate.class),
                    rows.getTimestamp("created_at").toInstant());
            var share = new ExpenseResponse.Share(rows.getObject("user_id", UUID.class),
                    amount(rows.getLong("share_cents")), amount(rows.getLong("outstanding_cents")));
            expenses.computeIfAbsent(expense, key -> new ArrayList<>()).add(share);
        }
        return expenses.entrySet().stream()
                .map(entry -> entry.getKey().withShares(entry.getValue()))
                .toList();
    }

    private static long toCents(BigDecimal amount) {
        return amount.movePointRight(2).longValueExact();
    }

    private static BigDecimal amount(long cents) {
        return BigDecimal.valueOf(cents, 2);
    }

    private static ResponseStatusException expenseNotFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Expense not found");
    }

    private record Expense(UUID id, UUID householdId, UUID payerUserId, String description, BigDecimal amount,
            LocalDate spentOn, Instant createdAt) {

        ExpenseResponse withShares(List<ExpenseResponse.Share> shares) {
            BigDecimal outstanding = shares.stream().map(ExpenseResponse.Share::outstandingAmount)
                    .reduce(ExpenseService.amount(0), BigDecimal::add);
            return new ExpenseResponse(id, householdId, payerUserId, description, amount, spentOn, createdAt,
                    outstanding, List.copyOf(shares));
        }
    }
}
