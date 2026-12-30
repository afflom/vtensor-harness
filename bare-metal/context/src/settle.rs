// A rejected frame has no successful Finish. Only the runtime owns the
// internal cancellation edge. A failed dispatched operation is still Running.
use crate::lifecycle::{Event, State};
impl State {
    pub fn settle(&mut self, success: bool) -> Event {
        let event = match (*self, success) {
            (State::Active, true) => Event::Finish,
            (State::Active, false) => Event::CancelActive,
            (State::Running, false) => Event::Reject,
            _ => panic!("invalid request settlement"),
        };
        self.step(event).expect("settlement denied");
        self.step(Event::Idle).expect("idle denied");
        event
    }
}
