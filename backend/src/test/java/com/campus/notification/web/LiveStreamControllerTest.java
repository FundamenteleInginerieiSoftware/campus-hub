package com.campus.notification.web;

import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.campus.common.error.ConflictException;
import com.campus.common.security.CurrentUser;
import com.campus.config.SecurityConfig;
import com.campus.notification.service.LiveStreams;
import com.campus.user.api.Role;
import com.campus.user.api.UserApi;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@WebMvcTest(LiveStreamController.class)
@Import(SecurityConfig.class)
class LiveStreamControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private LiveStreams liveStreams;

    @MockitoBean
    private CurrentUser currentUser;

    @MockitoBean
    private UserApi userApi;

    @Test
    void requiresLogin() throws Exception {
        mockMvc.perform(get("/api/v1/live/stream"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        verifyNoInteractions(liveStreams);
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    void opensAStreamForTheLoggedInUser() throws Exception {
        when(currentUser.id()).thenReturn(12L);
        when(liveStreams.open(12L)).thenReturn(new SseEmitter(60_000L));
        when(userApi.findActiveRole(12L)).thenReturn(Optional.of(Role.STUDENT));

        mockMvc.perform(get("/api/v1/live/stream"))
                .andExpect(request().asyncStarted())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"));

        verify(liveStreams).open(12L);
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    void rejectsStreamWhenUserWasDisabledMidRequest() throws Exception {
        SseEmitter emitter = new SseEmitter(60_000L);
        when(currentUser.id()).thenReturn(12L);
        when(liveStreams.open(12L)).thenReturn(emitter);
        when(userApi.findActiveRole(12L)).thenReturn(Optional.empty());

        mockMvc.perform(get("/api/v1/live/stream"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        verify(liveStreams).close(12L, emitter);
        verify(liveStreams, never()).completeAll(12L);
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    void closesOnlyNewEmitterWhenActiveCheckThrows() throws Exception {
        SseEmitter emitter = new SseEmitter(60_000L);
        when(currentUser.id()).thenReturn(12L);
        when(liveStreams.open(12L)).thenReturn(emitter);
        when(userApi.findActiveRole(12L)).thenThrow(new IllegalStateException("DB timeout"));

        mockMvc.perform(get("/api/v1/live/stream"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.code").value("INTERNAL_ERROR"));

        verify(liveStreams).close(12L, emitter);
        verify(liveStreams, never()).completeAll(12L);
    }

    @Test
    void checksTokenVersionWhenAuthenticatedWithJwt() throws Exception {
        when(currentUser.id()).thenReturn(12L);
        when(liveStreams.open(12L)).thenReturn(new SseEmitter(60_000L));
        when(userApi.findActiveRoleForTokenVersion(12L, 3)).thenReturn(Optional.of(Role.STUDENT));

        mockMvc.perform(get("/api/v1/live/stream")
                        .with(jwt().jwt(j -> j.subject("12").claim("ver", 3))))
                .andExpect(request().asyncStarted())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"));

        verify(userApi).findActiveRoleForTokenVersion(12L, 3);
    }

    @Test
    void rejectsStreamWhenJwtTokenVersionWasRevokedMidRequest() throws Exception {
        SseEmitter emitter = new SseEmitter(60_000L);
        when(currentUser.id()).thenReturn(12L);
        when(liveStreams.open(12L)).thenReturn(emitter);
        when(userApi.findActiveRoleForTokenVersion(12L, 1)).thenReturn(Optional.empty());

        mockMvc.perform(get("/api/v1/live/stream")
                        .with(jwt().jwt(j -> j.subject("12").claim("ver", 1))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        verify(liveStreams).close(12L, emitter);
        verify(liveStreams, never()).completeAll(12L);
    }

    @Test
    @WithMockUser(roles = "STUDENT")
    void limitIs409() throws Exception {
        when(currentUser.id()).thenReturn(12L);
        when(liveStreams.open(12L))
                .thenThrow(new ConflictException("LIVE_STREAM_LIMIT", "Too many open tabs for this account"));

        mockMvc.perform(get("/api/v1/live/stream"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("LIVE_STREAM_LIMIT"));
    }
}
