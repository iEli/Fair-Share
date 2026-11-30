package fairshare_backend.households;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.HttpHeaders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/households")
public class HouseholdController {

    private final SupabaseAuthClient authClient;
    private final HouseholdService householdService;
    private final HouseholdInviteService inviteService;

    public HouseholdController(SupabaseAuthClient authClient, HouseholdService householdService,
            HouseholdInviteService inviteService) {
        this.authClient = authClient;
        this.householdService = householdService;
        this.inviteService = inviteService;
    }

    @GetMapping
    public List<HouseholdResponse> list(
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization) {
        UUID userId = authClient.requireUserId(authorization);
        return householdService.listForUser(userId);
    }

    @GetMapping("/{householdId}")
    public HouseholdResponse details(@PathVariable UUID householdId,
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization) {
        UUID userId = authClient.requireUserId(authorization);
        return householdService.getForUser(householdId, userId);
    }

    @GetMapping("/{householdId}/members")
    public List<HouseholdService.MemberDisplay> members(@PathVariable UUID householdId,
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization) {
        return householdService.membersForUser(householdId, authClient.requireUserId(authorization));
    }

    @PostMapping("/{householdId}/invites")
    @ResponseStatus(HttpStatus.CREATED)
    public HouseholdInviteResponse invite(@PathVariable UUID householdId,
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization,
            @Valid @RequestBody CreateInviteRequest request) {
        UUID userId = authClient.requireUserId(authorization);
        return inviteService.create(householdId, userId, request.email());
    }

    @PostMapping("/invites/accept")
    public HouseholdResponse acceptInvite(
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization,
            @Valid @RequestBody AcceptInviteRequest request) {
        var user = authClient.requireUser(authorization);
        return inviteService.accept(request.code(), user);
    }

    public record AcceptInviteRequest(@NotBlank @Pattern(regexp = "[A-Za-z0-9_-]{43}") String code) {}

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public HouseholdResponse create(@RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization,
            @RequestBody(required = false) CreateHouseholdRequest request) {
        if (request == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Household name is required");
        }
        UUID userId = authClient.requireUserId(authorization);
        return householdService.create(request.name(), userId);
    }
}
