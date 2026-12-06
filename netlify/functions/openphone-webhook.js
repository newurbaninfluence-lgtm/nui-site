// openphone-webhook.js — NUI Contact Hub Webhook Receiver
const { maskEmail, maskPhone, maskName, redact, scrub } = require('./utils/log-safe');
// Handles ALL Quo (OpenPhone) webhook events:
//   message.received, message.delivered,
//   call.ringing, call.completed,
//   call.summary.completed, call.transcript.completed,
//   call.recording.completed
//
// Flow: Quo event → find/create contact in crm_contacts → log to activity_log
// Env vars: SUPABASE_URL, SUPABASE_SERVICE_KEY

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_KEY;

const supaHeaders = {
  'apikey': SUPABASE_KEY,
  'Authorization': `Bearer ${SUPABASE_KEY}`,
  'Content-Type': 'application/json',
};

// ── Supabase helpers ──────────────────────────────────────────────

async function findContactByPhone(phone) {
  if (!phone) return null;
  // Normalize: strip everything except digits, keep last 10
  const digits = phone.replace(/\D/g, '').slice(-10);
  if (digits.length < 10) return null;

  // Try multiple phone formats since we don't know how it was stored
  const e164 = `+1${digits}`;
  const formats = [phone, e164, digits, `1${digits}`];
  const orFilter = formats.map(f => `phone.eq.${encodeURIComponent(f)}`).join(',');

  const resp = await fetch(
    `${SUPABASE_URL}/rest/v1/crm_contacts?or=(${orFilter})&select=id,phone,first_name,last_name,status&limit=1`,
    { headers: supaHeaders }
  );
  const rows = await resp.json();
  return rows?.length > 0 ? rows[0] : null;
}

async function createContact(phone, source) {
  const resp = await fetch(`${SUPABASE_URL}/rest/v1/crm_contacts`, {
    method: 'POST',
    headers: { ...supaHeaders, 'Prefer': 'return=representation' },
    body: JSON.stringify({
      phone,
      source: source || 'quo_unknown',
      status: 'new_lead',
      last_activity_at: new Date().toISOString(),
    })
  });
  const rows = await resp.json();
  return Array.isArray(rows) ? rows[0] : rows;
}

async function logActivity(contactId, type, direction, content, metadata) {
  await fetch(`${SUPABASE_URL}/rest/v1/activity_log`, {
    method: 'POST',
    headers: { ...supaHeaders, 'Prefer': 'return=minimal' },
    body: JSON.stringify({
      contact_id: contactId,
      type,
      direction,
      content: content || '',
      metadata: metadata || {},
      read: false,
      created_at: new Date().toISOString(),
    })
  });
}

// Also write to communications table so CRM Conversations panel shows Quo data
async function logCommunication(contactId, channel, direction, message, metadata) {
  const internalTypes = ['sona_summary', 'transcript', 'recording', 'call_ringing'];
  if (internalTypes.includes(channel)) return; // don't clutter comms with internal events
  await fetch(`${SUPABASE_URL}/rest/v1/communications`, {
    method: 'POST',
    headers: { ...supaHeaders, 'Prefer': 'return=minimal' },
    body: JSON.stringify({
      channel,
      direction,
      message: message || '',
      client_id: contactId,
      metadata: metadata || {},
      read: false,
      created_at: new Date().toISOString(),
    })
  });
}

async function touchContact(contactId) {
  await fetch(`${SUPABASE_URL}/rest/v1/crm_contacts?id=eq.${contactId}`, {
    method: 'PATCH',
    headers: { ...supaHeaders, 'Prefer': 'return=minimal' },
    body: JSON.stringify({ last_activity_at: new Date().toISOString() })
  });
}

async function updateContactInfo(contactId, updates) {
  // Only update fields that have values and aren't already set
  const cleanUpdates = {};
  for (const [key, val] of Object.entries(updates)) {
    if (val && val.trim && val.trim().length > 0) cleanUpdates[key] = val.trim();
  }
  if (Object.keys(cleanUpdates).length === 0) return;
  cleanUpdates.last_activity_at = new Date().toISOString();
  await fetch(`${SUPABASE_URL}/rest/v1/crm_contacts?id=eq.${contactId}`, {
    method: 'PATCH',
    headers: { ...supaHeaders, 'Prefer': 'return=minimal' },
    body: JSON.stringify(cleanUpdates)
  });
  console.log(`[NUI] Contact ${contactId} updated:`, Object.keys(cleanUpdates).join(', '));
}

// Extract caller name/email from transcript text
function extractCallerInfo(text) {
  const info = {};
  if (!text) return info;

  // Extract name patterns
  const namePatterns = [
    /my name is ([A-Z][a-z]+ [A-Z][a-z]+)/i,
    /this is ([A-Z][a-z]+ [A-Z][a-z]+)/i,
    /I'm ([A-Z][a-z]+ [A-Z][a-z]+)/i,
    /i am ([A-Z][a-z]+ [A-Z][a-z]+)/i,
    /name'?s ([A-Z][a-z]+ [A-Z][a-z]+)/i,
    /call me ([A-Z][a-z]+ [A-Z][a-z]+)/i,
  ];
  for (const pattern of namePatterns) {
    const match = text.match(pattern);
    if (match) {
      const name = match[1].trim();
      // Skip if it's the AI assistant's name
      if (!/sona|monty|assistant/i.test(name)) {
        const parts = name.split(' ');
        info.first_name = parts[0];
        if (parts.length > 1) info.last_name = parts.slice(1).join(' ');
        break;
      }
    }
  }

  // Extract email
  const emailMatch = text.match(/[\w.-]+@[\w.-]+\.\w{2,}/i);
  if (emailMatch) info.email = emailMatch[0].toLowerCase();

  // Extract from summary format: "The caller, Bo Taylor" or "caller Bo Taylor"
  if (!info.first_name) {
    const summaryName = text.match(/(?:caller|client|customer)[,]?\s+([A-Z][a-z]+ [A-Z][a-z]+)/i);
    if (summaryName) {
      const parts = summaryName[1].trim().split(' ');
      info.first_name = parts[0];
      if (parts.length > 1) info.last_name = parts.slice(1).join(' ');
    }
  }

  return info;
}

// ── Phone extraction ──────────────────────────────────────────────

function extractPhone(obj, direction) {
  // For inbound: the caller's number is "from"
  // For outbound: the recipient's number is "to"
  if (!obj) return null;
  if (direction === 'incoming' || direction === 'inbound') return obj.from;
  if (direction === 'outgoing' || direction === 'outbound') return obj.to;
  // Fallback: use "from" for received, "to" for delivered
  return obj.from || obj.to;
}

// ── Ensure contact exists ─────────────────────────────────────────

async function ensureContact(phone, source) {
  if (!phone) return null;
  let contact = await findContactByPhone(phone);
  if (!contact) {
    contact = await createContact(phone, source);
    console.log(`[NUI] New contact created: ${maskPhone(phone)} → ${contact?.id}`);
  }
  return contact;
}

// The next upcoming call from this phone that is waiting on the client's YES → confirmed.
async function confirmByText(phone) {
  const d10 = String(phone || '').replace(/\D/g, '').slice(-10);
  if (d10.length !== 10) return null;
  const today = new Date().toISOString().slice(0, 10);
  const rows = await fetch(`${SUPABASE_URL}/rest/v1/meetings?client_phone=like.*${d10}&status=eq.scheduled&date=gte.${today}&metadata->>awaiting_client_confirm=not.is.null&select=id,client_name,date,time,metadata&order=date.asc,time.asc&limit=1`, { headers: supaHeaders }).then((r) => r.json());
  const m = Array.isArray(rows) && rows[0];
  if (!m) return null;
  const meta = require('./utils/booking-history').addHistory({ ...(m.metadata || {}), client_confirmed_at: new Date().toISOString() }, 'client_confirmed', 'client', { date: m.date, time: m.time });
  delete meta.awaiting_client_confirm;
  const r = await fetch(`${SUPABASE_URL}/rest/v1/meetings?id=eq.${m.id}&status=eq.scheduled`, { method: 'PATCH', headers: { ...supaHeaders, Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'confirmed', metadata: meta, updated_at: new Date().toISOString() }) });
  if (!r.ok) throw new Error('save ' + r.status);
  return { id: m.id, name: m.client_name || 'Client', date: m.date, time: m.time };
}

// ── Event Handlers ────────────────────────────────────────────────

async function handleMessageReceived(obj) {
  const phone = obj.from;
  const contact = await ensureContact(phone, 'quo_text');
  if (!contact) return { action: 'message_received_no_phone' };

  const msgMeta = { quo_message_id: obj.id, from: obj.from, to: obj.to, media: obj.media || [], conversation_id: obj.conversationId, phone_number_id: obj.phoneNumberId };
  await logActivity(contact.id, 'text', 'inbound', obj.body || '', msgMeta);
  await logCommunication(contact.id, 'sms', 'inbound', obj.body || '', msgMeta);
  await touchContact(contact.id);

  // ── TCPA opt-out detection ────────────────────────────────────────
  // If the inbound body is a STOP/UNSUB/CANCEL keyword, mark contact as
  // opted out AND insert into sms_suppression so no future sends fire.
  // OpenPhone also blocks at platform level but belt-and-suspenders here.
  const body = (obj.body || '').trim().toUpperCase();
  const STOP_KEYWORDS = /^(STOP|STOPALL|UNSUBSCRIBE|CANCEL|END|QUIT|OPTOUT|OPT\s*OUT|REMOVE)(\s|$|\.|!)/;
  if (STOP_KEYWORDS.test(body)) {
    console.log(`🛑 STOP keyword from ${maskPhone(phone)} — opting out contact ${contact.id}`);
    await fetch(`${SUPABASE_URL}/rest/v1/crm_contacts?id=eq.${contact.id}`, {
      method: 'PATCH',
      headers: { ...supaHeaders, 'Prefer': 'return=minimal' },
      body: JSON.stringify({
        sms_optout: true,
        sms_sequence_paused_at: new Date().toISOString(),
        status: 'unsubscribed'
      })
    }).catch(() => {});
    await fetch(`${SUPABASE_URL}/rest/v1/sms_suppression`, {
      method: 'POST',
      headers: { ...supaHeaders, 'Prefer': 'return=minimal,resolution=ignore-duplicates' },
      body: JSON.stringify({ phone, reason: 'user_replied_stop' })
    }).catch(() => {});
    return { action: 'message_received_optout', contactId: contact.id };
  }

  // ── Client confirms their call by texting YES ─────────────────────
  // Only when we asked them to (meetings.metadata.awaiting_client_confirm) and the call is still ahead.
  // Marks it 'confirmed', logs it in the booking's history, alerts Faren, and skips Monty for this reply.
  if (/^(YES|Y|YEP|YEAH|CONFIRM|CONFIRMED|OK|OKAY)\b/.test(body)) {
    const done = await confirmByText(phone).catch((e) => { console.warn('[OpenPhone] confirm failed:', e.message); return null; });
    if (done) {
      await require('./utils/phone-alert').alertOwner('new_text', `${done.name} confirmed their call for ${done.date} at ${done.time} (texted YES)`, phone);
      return { action: 'booking_confirmed_by_text', meetingId: done.id, contactId: contact.id };
    }
  }

  // ── Sequence pause on any other inbound ──────────────────────────
  // A reply = human engagement. Pause the SMS sequence so Monty can
  // take over the conversation without the scheduled drip talking over him.
  // Filter ensures we only PATCH once (idempotent, only fires the first time).
  fetch(`${SUPABASE_URL}/rest/v1/crm_contacts?id=eq.${contact.id}&sms_sequence_position=gte.1&sms_sequence_paused_at=is.null`, {
    method: 'PATCH',
    headers: { ...supaHeaders, 'Prefer': 'return=minimal' },
    body: JSON.stringify({
      sms_sequence_paused_at: new Date().toISOString(),
      status: 'hot_lead'
    })
  }).then(() => console.log(`🔥 SMS sequence paused (reply) — contact ${contact.id}`))
    .catch(() => {});

  // ── Trigger Monty auto-reply ──────────────────────────────────────
  // Fire-and-forget — don't let Monty failures block the webhook 200 response
  triggerMontyReply(obj).catch(e => console.warn('[OpenPhone] Monty trigger failed:', e.message));

  await require('./utils/phone-alert').alertOwner('new_text', 'New text from ' + ([contact.first_name, contact.last_name].filter(Boolean).join(' ') || phone) + ': ' + String(obj.body || '').slice(0, 120), phone);
  return { action: 'message_received', contactId: contact.id };
}

async function handleMessageDelivered(obj) {
  const phone = obj.to;
  const contact = await ensureContact(phone, 'quo_text');
  if (!contact) return { action: 'message_delivered_no_phone' };

  const delivMeta = { quo_message_id: obj.id, from: obj.from, to: obj.to, status: obj.status, conversation_id: obj.conversationId, handler: 'team_manual' };
  await logActivity(contact.id, 'text', 'outbound', obj.body || '', delivMeta);
  await logCommunication(contact.id, 'sms', 'outbound', obj.body || '', delivMeta);
  await touchContact(contact.id);
  return { action: 'message_delivered', contactId: contact.id };
}

async function handleCallRinging(obj) {
  const phone = extractPhone(obj, obj.direction);
  const contact = await ensureContact(phone, 'quo_call');
  if (!contact) return { action: 'call_ringing_no_phone' };

  await logActivity(contact.id, 'call_ringing', obj.direction === 'incoming' ? 'inbound' : 'outbound', 
    `Incoming call from ${obj.from}`, {
    quo_call_id: obj.id,
    from: obj.from,
    to: obj.to,
    direction: obj.direction,
  });
  return { action: 'call_ringing', contactId: contact.id };
}

async function handleCallCompleted(obj) {
  const phone = extractPhone(obj, obj.direction);
  const contact = await ensureContact(phone, 'quo_call');
  if (!contact) return { action: 'call_completed_no_phone' };

  // Calculate duration in seconds
  let durationSec = null;
  if (obj.answeredAt && obj.completedAt) {
    durationSec = Math.round((new Date(obj.completedAt) - new Date(obj.answeredAt)) / 1000);
  }
  const wasAnswered = !!obj.answeredAt;
  const durationDisplay = durationSec ? `${Math.floor(durationSec/60)}m ${durationSec%60}s` : 'missed';
  const dirLabel = obj.direction === 'incoming' ? 'Inbound' : 'Outbound';
  const content = wasAnswered
    ? `${dirLabel} call — ${durationDisplay}`
    : `${dirLabel} call — missed/unanswered`;

  const callMeta = { quo_call_id: obj.id, from: obj.from, to: obj.to, direction: obj.direction, status: obj.status, answered: wasAnswered, duration_seconds: durationSec, created_at: obj.createdAt, answered_at: obj.answeredAt, completed_at: obj.completedAt, voicemail: obj.voicemail, conversation_id: obj.conversationId };
  await logActivity(contact.id, 'call', obj.direction === 'incoming' ? 'inbound' : 'outbound', content, callMeta);
  await logCommunication(contact.id, 'call', obj.direction === 'incoming' ? 'inbound' : 'outbound', content, callMeta);
  await touchContact(contact.id);
  // Missed inbound call — send AI follow-up SMS
  if (!wasAnswered && obj.direction === 'incoming') {
    const contactName = [contact.first_name, contact.last_name].filter(Boolean).join(' ') || null;
    triggerMissedCallSMS(phone, contactName).catch(e => console.warn('[OpenPhone] Missed call SMS error:', e.message));
  }
  if (!wasAnswered && obj.direction === 'incoming') {
    await require('./utils/phone-alert').alertOwner('missed_call', 'Missed call from ' + ([contact.first_name, contact.last_name].filter(Boolean).join(' ') || phone), phone);
  }
  return { action: 'call_completed', contactId: contact.id, answered: wasAnswered, duration: durationSec };
}

async function handleCallSummary(obj) {
  // call.summary.completed — Sona/AI-generated summary
  // obj has: callId, summary (array), nextSteps (array)
  // We need to find the contact by callId — look up the call activity we already logged
  const callId = obj.callId;
  
  // Find existing call activity by quo_call_id in metadata
  const resp = await fetch(
    `${SUPABASE_URL}/rest/v1/activity_log?metadata->>quo_call_id=eq.${callId}&type=eq.call&select=contact_id&limit=1`,
    { headers: supaHeaders }
  );
  const rows = await resp.json();
  const contactId = rows?.[0]?.contact_id;
  if (!contactId) {
    console.log(`[NUI] call.summary: no matching call found for ${callId}`);
    return { action: 'call_summary_orphaned', callId };
  }

  const summaryText = Array.isArray(obj.summary) ? obj.summary.join('\n') : (obj.summary || '');
  const nextStepsText = Array.isArray(obj.nextSteps) ? obj.nextSteps.join('\n') : (obj.nextSteps || '');
  const content = `Summary: ${summaryText}${nextStepsText ? '\n\nNext Steps: ' + nextStepsText : ''}`;

  await logActivity(contactId, 'sona_summary', 'internal', content, {
    call_id: callId,
    summary: obj.summary,
    next_steps: obj.nextSteps,
    status: obj.status,
  });

  // Mark contact as Sona-qualified
  await fetch(`${SUPABASE_URL}/rest/v1/crm_contacts?id=eq.${contactId}`, {
    method: 'PATCH',
    headers: { ...supaHeaders, 'Prefer': 'return=minimal' },
    body: JSON.stringify({ sona_qualified: true, last_activity_at: new Date().toISOString() })
  });

  // Extract caller name/email from summary and update contact
  const callerInfo = extractCallerInfo(summaryText + ' ' + nextStepsText);
  if (callerInfo.first_name || callerInfo.email) {
    await updateContactInfo(contactId, callerInfo);
  }

  return { action: 'call_summary_logged', contactId };
}

async function handleCallTranscript(obj) {
  const callId = obj.callId;
  const resp = await fetch(
    `${SUPABASE_URL}/rest/v1/activity_log?metadata->>quo_call_id=eq.${callId}&type=eq.call&select=contact_id&limit=1`,
    { headers: supaHeaders }
  );
  const rows = await resp.json();
  const contactId = rows?.[0]?.contact_id;
  if (!contactId) return { action: 'call_transcript_orphaned', callId };

  // Transcript can be a string or array of dialogue objects
  let transcriptText = '';
  if (typeof obj.transcript === 'string') {
    transcriptText = obj.transcript;
  } else if (Array.isArray(obj.dialogue || obj.transcript)) {
    const dialogue = obj.dialogue || obj.transcript;
    transcriptText = dialogue.map(d => `${d.speaker || d.role || '?'}: ${d.content || d.text || ''}`).join('\n');
  }

  await logActivity(contactId, 'transcript', 'internal', transcriptText, {
    call_id: callId,
    raw_transcript: obj.transcript || obj.dialogue,
  });

  // Extract caller name/email from transcript and update contact
  const callerInfo = extractCallerInfo(transcriptText);
  if (callerInfo.first_name || callerInfo.email) {
    await updateContactInfo(contactId, callerInfo);
  }

  return { action: 'call_transcript_logged', contactId };
}

async function handleCallRecording(obj) {
  const callId = obj.callId;
  const resp = await fetch(
    `${SUPABASE_URL}/rest/v1/activity_log?metadata->>quo_call_id=eq.${callId}&type=eq.call&select=contact_id&limit=1`,
    { headers: supaHeaders }
  );
  const rows = await resp.json();
  const contactId = rows?.[0]?.contact_id;
  if (!contactId) return { action: 'call_recording_orphaned', callId };

  await logActivity(contactId, 'recording', 'internal', 'Call recording available', {
    call_id: callId,
    recording_url: obj.url || obj.recordingUrl,
    duration: obj.duration,
  });
  return { action: 'call_recording_logged', contactId };
}


// ── Monty auto-reply trigger ─────────────────────────────────────────────
// Forwards the inbound SMS payload to the sms-monty function so Monty
// can engage the lead with NEPQ qualifying questions via OpenPhone.
async function triggerMontyReply(obj) {
  const SITE_URL = process.env.URL || 'https://newurbaninfluence.com';
  const res = await fetch(`${SITE_URL}/.netlify/functions/sms-monty`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // sms-monty expects: payload.data.object.body (or .text), payload.data.object.from
    body: JSON.stringify({ data: { object: obj } })
  });
  if (!res.ok) {
    const errText = await res.text();
    console.warn(`[OpenPhone] sms-monty returned ${res.status}: ${errText.slice(0, 200)}`);
  } else {
    const result = await res.json();
    console.log(`[OpenPhone] Monty replied → score:${result?.intelligence?.intent_score} sentiment:${result?.intelligence?.sentiment}`);
  }
}

// ── Missed inbound call — AI SMS follow-up ───────────────────────────────
async function triggerMissedCallSMS(phone, contactName) {
  const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY;
  const OP_KEY  = process.env.OPENPHONE_API_KEY;
  const OP_FROM = process.env.OPENPHONE_PHONE_NUMBER;
  if (!ANTHROPIC_KEY || !OP_KEY || !OP_FROM) return;
  try {
    const nameRef = contactName ? ('Hey ' + contactName.split(' ')[0]) : 'Hey';
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': ANTHROPIC_KEY, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'claude-haiku-4-5-20251001', max_tokens: 80, messages: [{ role: 'user', content: 'Write a 1-sentence SMS from Faren Young at New Urban Influence (NUI Detroit branding agency). Someone called but no one answered. Sound human and warm. Offer to call back or have them reply. Name: ' + nameRef + '. Under 140 chars, end with "- Faren".' }] })
    });
    const d   = await res.json();
    const sms = d.content?.[0]?.text?.trim();
    if (!sms) return;
    await fetch('https://api.openphone.com/v1/messages', {
      method: 'POST',
      headers: { 'Authorization': OP_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: sms, from: OP_FROM, to: [phone] })
    });
    console.log('[OpenPhone] Missed call SMS sent to', maskPhone(phone));
  } catch(e) { console.warn('[OpenPhone] Missed call SMS failed:', e.message); }
}
// ── Main Handler ──────────────────────────────────────────────────

exports.handler = async (event) => {
  // Only accept POST
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  // Check Supabase config
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.error('[NUI] Missing SUPABASE_URL or SUPABASE_SERVICE_KEY');
    return { statusCode: 500, body: JSON.stringify({ error: 'Server not configured' }) };
  }

  try {
    const payload = JSON.parse(event.body || '{}');
    const eventType = payload.type;
    const obj = payload.data?.object || {};

    console.log(`[NUI] Quo webhook: ${eventType} | id: ${payload.id}`);

    let result;

    switch (eventType) {
      case 'message.received':
        result = await handleMessageReceived(obj);
        break;
      case 'message.sent':
      case 'message.delivered':
        result = await handleMessageDelivered(obj);
        break;
      case 'call.ringing':
        result = await handleCallRinging(obj);
        break;
      case 'call.completed':
        result = await handleCallCompleted(obj);
        break;
      case 'call.summary.completed':
        result = await handleCallSummary(obj);
        break;
      case 'call.transcript.completed':
        result = await handleCallTranscript(obj);
        break;
      case 'call.recording.completed':
        result = await handleCallRecording(obj);
        break;
      default:
        console.log(`[NUI] Unhandled event type: ${eventType}`);
        result = { action: 'unhandled', type: eventType };
    }

    return {
      statusCode: 200,
      body: JSON.stringify({ success: true, ...result })
    };

  } catch (err) {
    console.error('[NUI] Webhook error:', err);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: err.message || 'Webhook processing failed' })
    };
  }
};
