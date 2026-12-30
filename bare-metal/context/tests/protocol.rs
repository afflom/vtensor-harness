// Independent guest-side lifecycle checks. A successful path can only
// settle once and errors are attributed to the owner that incurred them.
#[path = "../.local/system/lifecycle.rs"]
mod lifecycle;
#[path = "../.local/system/protocol.rs"]
mod protocol;
use lifecycle::{Event, State};

#[test]
fn complete_and_reject_with_exact_ownership() {
    let mut state = State::default();
    state.activate();
    assert_eq!(state, State::Ready);
    for (worked, success, event) in [
        (false, false, Event::CancelActive),
        (true, false, Event::Reject),
        (true, true, Event::Finish),
        (false, true, Event::Finish),
    ] {
        state.open();
        assert_eq!(state, State::Active);
        if worked {
            state.begin_work();
            assert_eq!(state, State::Running);
            if success {
                state.confirm_work();
                assert_eq!(state, State::Active);
            }
        }
        assert_eq!(state.settle(success) as usize, event as usize);
        assert_eq!(state, State::Ready);
    }
    state.shutdown();
    assert_eq!(state, State::Cold);
}

#[test]
fn invalid_settlements_are_atomic() {
    for mut state in [State::Cold, State::Ready, State::Draining, State::Running] {
        for success in [false, true] {
            if state == State::Running && !success {
                continue;
            }
            let before = state;
            assert!(std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                state.settle(success);
            }))
            .is_err());
            assert_eq!(state, before);
        }
    }
}
