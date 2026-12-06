use crate::protocol::session::{MessageFrom, SessionEvent, SessionEventEnvelope, TurnOutcome, UserMessageMode};

/// Folded item rendered in the chat feed (mirror of `TranscriptItem` in `Transcript.kt`).
#[derive(Debug, Clone, PartialEq)]
pub enum TranscriptItem {
    User {
        key: String,
        text: String,
        mode: UserMessageMode,
        ts: i64,
        /// `None` = tu mensaje; si no, otro agente o un aviso de Potion.
        from: Option<MessageFrom>,
    },
    Agent {
        message_id: String,
        text: String,
        streaming: bool,
        ts: i64,
    },
    Tool {
        tool_use_id: String,
        name: String,
        summary: String,
        result: Option<String>,
        is_error: bool,
        ts: i64,
        output: Option<String>,
    },
    TurnEnded {
        key: String,
        outcome: TurnOutcome,
        cost_usd: f64,
        ts: i64,
        context_tokens: u64,
    },
    Failure {
        key: String,
        message: String,
        ts: i64,
    },
}

impl TranscriptItem {
    pub fn key(&self) -> String {
        match self {
            Self::User { key, .. } | Self::TurnEnded { key, .. } | Self::Failure { key, .. } => {
                key.clone()
            }
            Self::Agent { message_id, .. } => format!("m:{message_id}"),
            Self::Tool { tool_use_id, .. } => format!("t:{tool_use_id}"),
        }
    }

    pub fn ts(&self) -> i64 {
        match self {
            Self::User { ts, .. }
            | Self::Agent { ts, .. }
            | Self::Tool { ts, .. }
            | Self::TurnEnded { ts, .. }
            | Self::Failure { ts, .. } => *ts,
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Transcript {
    pub items: Vec<TranscriptItem>,
    pub last_seq: i64,
}

impl Transcript {
    pub fn context_tokens(&self) -> u64 {
        self.items
            .iter()
            .rev()
            .find_map(|item| match item {
                TranscriptItem::TurnEnded { context_tokens, .. } if *context_tokens > 0 => {
                    Some(*context_tokens)
                }
                _ => None,
            })
            .unwrap_or(0)
    }

    pub fn tool_ids(&self) -> std::collections::HashSet<String> {
        self.items
            .iter()
            .filter_map(|i| match i {
                TranscriptItem::Tool { tool_use_id, .. } => Some(tool_use_id.clone()),
                _ => None,
            })
            .collect()
    }

    pub fn reduce(&mut self, env: &SessionEventEnvelope) -> bool {
        if let Some(seq) = env.seq {
            if seq <= self.last_seq {
                return false;
            }
            self.last_seq = seq;
        }
        apply_event(&mut self.items, env);
        true
    }

    pub fn reduce_all(&mut self, envs: &[SessionEventEnvelope]) {
        for env in envs {
            self.reduce(env);
        }
    }
}

fn apply_event(items: &mut Vec<TranscriptItem>, env: &SessionEventEnvelope) {
    let key = format!("s:{}", env.seq.unwrap_or(env.ts));
    match &env.event {
        SessionEvent::UserMessage { text, mode, from } => items.push(TranscriptItem::User {
            key,
            text: text.clone(),
            mode: *mode,
            ts: env.ts,
            from: from.clone(),
        }),
        SessionEvent::TextDelta { message_id, delta } => {
            upsert_agent(items, message_id, env.ts, |text, streaming| {
                text.push_str(delta);
                *streaming = true;
            });
        }
        SessionEvent::Text { message_id, text } => final_text(items, message_id, text, env.ts),
        SessionEvent::ToolUse {
            tool_use_id,
            name,
            summary,
            ..
        } => items.push(TranscriptItem::Tool {
            tool_use_id: tool_use_id.clone(),
            name: name.clone(),
            summary: summary.clone(),
            result: None,
            is_error: false,
            ts: env.ts,
            output: None,
        }),
        SessionEvent::ToolResult {
            tool_use_id,
            is_error,
            summary,
            output,
        } => {
            for item in items.iter_mut() {
                if let TranscriptItem::Tool {
                    tool_use_id: id,
                    result,
                    is_error: err,
                    output: out,
                    ..
                } = item
                {
                    if id == tool_use_id {
                        *result = Some(summary.clone());
                        *err = *is_error;
                        *out = Some(output.clone().unwrap_or_else(|| summary.clone()));
                    }
                }
            }
        }
        SessionEvent::TurnEnd {
            outcome,
            num_turns,
            cost_usd,
            usage,
        } => {
            close_streaming(items);
            let turns = u64::from((*num_turns).max(1));
            let total = usage.input_tokens + usage.cache_read_tokens + usage.cache_creation_tokens;
            items.push(TranscriptItem::TurnEnded {
                key,
                outcome: *outcome,
                cost_usd: *cost_usd,
                ts: env.ts,
                context_tokens: total / turns,
            });
        }
        SessionEvent::RuntimeError { message } => {
            close_streaming(items);
            items.push(TranscriptItem::Failure {
                key,
                message: message.clone(),
                ts: env.ts,
            });
        }
    }
}

fn upsert_agent(
    items: &mut Vec<TranscriptItem>,
    message_id: &str,
    ts: i64,
    update: impl FnOnce(&mut String, &mut bool),
) {
    if let Some(TranscriptItem::Agent {
        text, streaming, ..
    }) = items
        .iter_mut()
        .find(|i| matches!(i, TranscriptItem::Agent { message_id: id, .. } if id == message_id))
    {
        update(text, streaming);
        return;
    }
    let mut text = String::new();
    let mut streaming = true;
    update(&mut text, &mut streaming);
    items.push(TranscriptItem::Agent {
        message_id: message_id.to_string(),
        text,
        streaming,
        ts,
    });
}

fn final_text(items: &mut Vec<TranscriptItem>, message_id: &str, final_body: &str, ts: i64) {
    let known = items
        .iter()
        .any(|i| matches!(i, TranscriptItem::Agent { message_id: id, .. } if id == message_id));
    if !known {
        if let Some(TranscriptItem::Agent {
            message_id: id,
            text,
            streaming,
            ts: old_ts,
        }) = items
            .iter_mut()
            .rev()
            .find(|i| matches!(i, TranscriptItem::Agent { streaming: true, .. }))
        {
            *id = message_id.to_string();
            *text = final_body.to_string();
            *streaming = false;
            *old_ts = ts;
            return;
        }
    }
    upsert_agent(items, message_id, ts, |text, streaming| {
        *text = final_body.to_string();
        *streaming = false;
    });
}

fn close_streaming(items: &mut [TranscriptItem]) {
    for item in items.iter_mut() {
        if let TranscriptItem::Agent { streaming, .. } = item {
            *streaming = false;
        }
    }
}
