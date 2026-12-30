//! Conversation state advances only through actual evaluated positions.
use super::*;
use crate::language;
use decode::Sequence;

pub fn start() -> Vec<usize> {
    language::START.to_vec()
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
        lex::extend(text, &mut ids);
        ids.extend_from_slice(language::REPLY);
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
        self.pending.extend_from_slice(language::NEXT);
        Ok((prior, ids.len(), pending.is_none()))
    }
}
