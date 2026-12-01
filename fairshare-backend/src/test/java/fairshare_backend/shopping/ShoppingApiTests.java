package fairshare_backend.shopping;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.web.server.ResponseStatusException;

import fairshare_backend.households.HouseholdService;
import fairshare_backend.households.SupabaseAuthClient;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Sql({"/households-schema.sql", "/shopping-schema.sql"})
class ShoppingApiTests {
    @Autowired MockMvc mvc;
    @Autowired HouseholdService households;
    @Autowired JdbcTemplate jdbc;
    @MockitoBean SupabaseAuthClient auth;

    private UUID owner;
    private String shared;
    private String otherHousehold;

    @BeforeEach
    void setUp() {
        owner = UUID.randomUUID();
        UUID roommate = UUID.randomUUID();
        UUID outsider = UUID.randomUUID();
        jdbc.update("insert into auth.users (id) values (?), (?), (?)", owner, roommate, outsider);
        UUID sharedId = households.create("Shared home", owner).id();
        jdbc.update("insert into public.household_members (household_id, user_id) values (?, ?)", sharedId, roommate);
        shared = "/api/households/" + sharedId + "/shopping";
        otherHousehold = "/api/households/" + households.create("Other home", roommate).id() + "/shopping";
        when(auth.requireUserId("Bearer owner")).thenReturn(owner);
        when(auth.requireUserId("Bearer roommate")).thenReturn(roommate);
        when(auth.requireUserId("Bearer outsider")).thenReturn(outsider);
        when(auth.requireUserId(null)).thenThrow(new ResponseStatusException(HttpStatus.UNAUTHORIZED));
    }

    @Test
    void sharesItemsAndCheckoffsWithRoommatesInTheSameHousehold() throws Exception {
        UUID id = UUID.randomUUID();
        mvc.perform(get(shared).header("Authorization", "Bearer roommate"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        add(id, "Bread").andExpect(status().isCreated())
                .andExpect(jsonPath("$.addedByUserId").value(owner.toString()))
                .andExpect(jsonPath("$.category").value("Grocery"))
                .andExpect(jsonPath("$.checked").value(false));
        add(id, "Bread").andExpect(status().isCreated());
        add(id, "Different item").andExpect(status().isConflict());

        mvc.perform(get(shared).header("Authorization", "Bearer roommate"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].name").value("Bread"));
        setChecked(shared, id, "roommate", true).andExpect(status().isOk());
        setChecked(shared, id, "roommate", true).andExpect(status().isOk());
        mvc.perform(get(shared).header("Authorization", "Bearer owner"))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].checked").value(true));
        setChecked(shared, id, "owner", false).andExpect(status().isOk())
                .andExpect(jsonPath("$.checked").value(false));
    }

    @Test
    void blocksNonmembersAndKeepsShoppingItemsInTheirOwnHouseholds() throws Exception {
        UUID id = UUID.randomUUID();
        add(id, "Bread").andExpect(status().isCreated());
        mvc.perform(get(shared)).andExpect(status().isUnauthorized());
        mvc.perform(get(shared).header("Authorization", "Bearer outsider")).andExpect(status().isNotFound());
        setChecked(shared, id, "outsider", true).andExpect(status().isNotFound());
        setChecked(otherHousehold, id, "roommate", true).andExpect(status().isNotFound());
        mvc.perform(get(otherHousehold).header("Authorization", "Bearer roommate"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        add(UUID.randomUUID(), "   ").andExpect(status().isBadRequest());
        mvc.perform(patch(shared + "/" + id).header("Authorization", "Bearer owner")
                .contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isBadRequest());
    }

    private ResultActions add(UUID id, String name) throws Exception {
        return mvc.perform(post(shared).header("Authorization", "Bearer owner")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"id":"%s","name":"%s","category":" Grocery "}
                        """.formatted(id, name)));
    }

    private ResultActions setChecked(String path, UUID id, String actor, boolean checked) throws Exception {
        return mvc.perform(patch(path + "/" + id).header("Authorization", "Bearer " + actor)
                .contentType(MediaType.APPLICATION_JSON).content("{\"checked\":" + checked + "}"));
    }
}
