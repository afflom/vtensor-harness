use crate::lifecycle::{State,Event};
impl State {
pub fn activate(&mut self){
self.step(Event::Bind).expect("refused transition");
}
pub fn open(&mut self){
self.step(Event::Open).expect("refused transition");
}
pub fn begin_work(&mut self){
self.step(Event::Dispatch).expect("refused transition");
}
pub fn confirm_work(&mut self){
self.step(Event::Confirm).expect("refused transition");
}
pub fn shutdown(&mut self){
self.step(Event::Unbind).expect("refused transition");
}
pub fn settle(&mut self,ok:bool)->Event {match (*self,ok){
(State::Active,true)=>{
self.step(Event::Finish).expect("refused transition");
self.step(Event::Idle).expect("refused transition");
Event::Finish},
(State::Active,false)=>{
self.step(Event::CancelActive).expect("refused transition");
self.step(Event::Idle).expect("refused transition");
Event::CancelActive},
(State::Running,false)=>{
self.step(Event::Reject).expect("refused transition");
self.step(Event::Idle).expect("refused transition");
Event::Reject},
_=>panic!("invalid settlement owner"),
}}
}
