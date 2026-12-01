package fairshare_backend.shopping;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import fairshare_backend.households.HouseholdService;

@Service
public class ShoppingService {
    private static final String ITEMS = """
            select id, name, category, added_by_user_id, checked
            from public.shopping_items where household_id = ?
            """;

    private final JdbcTemplate jdbc;
    private final HouseholdService households;

    public ShoppingService(JdbcTemplate jdbc, HouseholdService households) {
        this.jdbc = jdbc;
        this.households = households;
    }

    @Transactional(readOnly = true)
    public List<Item> list(UUID householdId, UUID userId) {
        households.getForUser(householdId, userId);
        return jdbc.query(ITEMS + "order by checked, created_at desc, id desc", this::readItem, householdId);
    }

    @Transactional
    public Item add(UUID householdId, UUID userId, UUID itemId, String name, String category) {
        households.getForUser(householdId, userId);
        String itemName = name.strip();
        String itemCategory = category == null || category.isBlank() ? null : category.strip();
        if (itemName.isEmpty() || itemName.indexOf('\0') >= 0
                || (itemCategory != null && itemCategory.indexOf('\0') >= 0)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid item name or category");
        }

        jdbc.update("""
                insert into public.shopping_items (household_id, id, name, category, added_by_user_id)
                values (?, ?, ?, ?, ?) on conflict do nothing
                """, householdId, itemId, itemName, itemCategory, userId);
        Item item = find(householdId, itemId);
        if (!itemName.equals(item.name()) || !Objects.equals(itemCategory, item.category())
                || !userId.equals(item.addedByUserId())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This item ID is already in use");
        }
        return item;
    }

    @Transactional
    public Item setChecked(UUID householdId, UUID userId, UUID itemId, boolean checked) {
        households.getForUser(householdId, userId);
        int updated = jdbc.update("""
                update public.shopping_items set checked = ? where household_id = ? and id = ?
                """, checked, householdId, itemId);
        if (updated == 0) throw notFound();
        return find(householdId, itemId);
    }

    private Item find(UUID householdId, UUID itemId) {
        return jdbc.query(ITEMS + "and id = ?", this::readItem, householdId, itemId)
                .stream().findFirst().orElseThrow(ShoppingService::notFound);
    }

    private Item readItem(ResultSet row, int index) throws SQLException {
        return new Item(row.getObject("id", UUID.class), row.getString("name"), row.getString("category"),
                row.getObject("added_by_user_id", UUID.class), row.getBoolean("checked"));
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Shopping item not found");
    }

    public record Item(UUID id, String name, String category, UUID addedByUserId, boolean checked) {}
}
