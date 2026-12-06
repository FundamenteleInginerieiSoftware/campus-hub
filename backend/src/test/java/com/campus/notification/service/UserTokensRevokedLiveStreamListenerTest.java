package com.campus.notification.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.campus.user.api.UserTokensRevokedEvent;
import java.lang.reflect.Method;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

class UserTokensRevokedLiveStreamListenerTest {

    @Test
    void closesAllOpenStreamsWhenTokensAreRevoked() {
        LiveStreams liveStreams = mock(LiveStreams.class);
        UserTokensRevokedLiveStreamListener listener = new UserTokensRevokedLiveStreamListener(liveStreams);

        listener.onUserTokensRevoked(new UserTokensRevokedEvent(42L));

        verify(liveStreams).completeAll(42L);
    }

    @Test
    void listensAfterCommit() throws Exception {
        Method method = UserTokensRevokedLiveStreamListener.class.getMethod(
                "onUserTokensRevoked", UserTokensRevokedEvent.class);
        TransactionalEventListener annotation = method.getAnnotation(TransactionalEventListener.class);

        assertThat(annotation)
                .as(
                        "listener must be annotated with @TransactionalEventListener(AFTER_COMMIT); see UserTokensRevokedEvent")
                .isNotNull();
        assertThat(annotation.phase())
                .as(
                        "must close streams only after the password change/reset commits; see UserTokensRevokedLiveStreamListener")
                .isEqualTo(TransactionPhase.AFTER_COMMIT);
    }
}
