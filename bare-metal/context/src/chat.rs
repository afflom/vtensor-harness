//! Conversation state advances only through actual evaluated positions.
use super::*;
use chat_binding::*;
use decode::Sequence;

pub fn start() -> Vec<usize> {
    let mut ids = vec![OPEN];
    ids.extend(lex::encode("system\n"));
    ids.extend(lex::encode(SYSTEM));
    ids.push(CLOSE);
    ids.extend(lex::encode("\n"));
    ids.push(OPEN);
    ids.extend(lex::encode("user\n"));
    ids
}
pub fn turn(text: &str) -> Vec<usize> {
    let mut ids = lex::encode(text);
    ids.push(CLOSE);
    ids.extend(lex::encode("\n"));
    ids.push(OPEN);
    ids.extend(lex::encode("assistant\n"));
    ids.extend([THINK, END_THINK]);
    ids
}
pub struct Chat {
    pub sequence: Sequence,
    pub pending: Vec<usize>,
}
impl Chat {
    pub fn resume(data: &[u8], digest: &[u8; 32]) -> Self {
        Self {
            sequence: Sequence::restore(data, digest),
            pending: Vec::new(),
        }
    }
    #[cfg(target_os = "linux")]
    pub fn new() -> Self {
        Self {
            sequence: Sequence::new(),
            pending: start(),
        }
    }
    pub fn ask(
        &mut self,
        db: &mut Store,
        life: &mut lifecycle::State,
        text: &str,
        limit: Option<usize>,
        emit: impl FnMut(&[u8]),
    ) -> Result<(usize, usize, bool), &'static str> {
        if text.trim().is_empty() {
            return Err("empty message");
        }
        let mut ids = self.pending.clone();
        ids.extend(turn(text));
        let prior = self.sequence.history.len();
        let left = CONTEXT
            .checked_sub(prior + ids.len())
            .ok_or("context exhausted")?
            + 1;
        let count = limit.unwrap_or(left);
        if count == 0 || count > left {
            return Err("generation request outside model context");
        }
        report!("TURN reused {} added {} budget {}", prior, ids.len(), count);
        let pending = self.sequence.infer(db, &ids, count, life, emit);
        self.pending.clear();
        self.pending.extend(pending);
        self.pending.push(CLOSE);
        self.pending.extend(lex::encode("\n"));
        self.pending.push(OPEN);
        self.pending.extend(lex::encode("user\n"));
        Ok((prior, ids.len(), pending.is_none()))
    }
}
