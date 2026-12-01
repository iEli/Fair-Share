package fairshare_backend.shopping;

import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import fairshare_backend.households.SupabaseAuthClient;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

@RestController
@RequestMapping("/api/households/{householdId}/shopping")
public class ShoppingController {
    private final SupabaseAuthClient auth;
    private final ShoppingService shopping;

    public ShoppingController(SupabaseAuthClient auth, ShoppingService shopping) {
        this.auth = auth;
        this.shopping = shopping;
    }

    @GetMapping
    public List<ShoppingService.Item> list(@PathVariable UUID householdId,
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization) {
        return shopping.list(householdId, auth.requireUserId(authorization));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ShoppingService.Item add(@PathVariable UUID householdId,
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization,
            @Valid @RequestBody AddItem request) {
        return shopping.add(householdId, auth.requireUserId(authorization), request.id(), request.name(), request.category());
    }

    @PatchMapping("/{itemId}")
    public ShoppingService.Item setChecked(@PathVariable UUID householdId, @PathVariable UUID itemId,
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization,
            @Valid @RequestBody SetChecked request) {
        return shopping.setChecked(householdId, auth.requireUserId(authorization), itemId, request.checked());
    }

    public record AddItem(@NotNull UUID id, @NotBlank @Size(max = 100) String name,
            @Size(max = 60) String category) {}

    public record SetChecked(@NotNull Boolean checked) {}
}
