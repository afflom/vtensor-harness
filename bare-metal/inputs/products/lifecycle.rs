// Console blake3:01ecb48d16f7403123e9f491d3c6b5c07e8ab4810710b84676c2484ef1f2976d
#[derive(Clone,Copy,Debug,PartialEq,Eq,Default)]
pub enum State { #[default] Cold, Ready, Active, Running, Draining }
#[derive(Clone,Copy,Debug)]
#[allow(dead_code)]
pub enum Event { Bind, Open, Dispatch, Confirm, Finish, CancelActive, Revoke, Reject, Idle, Unbind, Invalidate }
impl State {
    pub fn step(&mut self, event: Event) -> Option<()> {
        static TABLE: [[Option<State>; 11]; 5] = [
[Some(State::Ready),None,None,None,None,None,None,None,None,None,None],[None,Some(State::Active),None,None,None,None,None,None,None,Some(State::Cold),None],[None,None,Some(State::Running),None,Some(State::Draining),Some(State::Draining),None,None,None,None,None],[None,None,None,Some(State::Active),None,None,Some(State::Draining),Some(State::Draining),None,None,None],[None,None,None,None,None,None,None,None,Some(State::Ready),None,Some(State::Cold)],
        ];
        *self = TABLE[*self as usize][event as usize]?;
        Some(())
    }
}
