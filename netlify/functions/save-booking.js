// save-booking.js — Netlify Function
// Saves meeting/booking to Supabase, checks for conflicts
// GET ?date=all → returns all bookings
// GET ?hours=1 → the booking hours (public)
// POST { ...meetingData } → creates booking, returns { meeting }
// Env vars: SUPABASE_URL, SUPABASE_SERVICE_KEY

const { requireAdmin } = require('./utils/security');
const invite = require('./utils/call-invite');
const hours = require('./utils/booking-hours');
const notify = require('./utils/booking-notify');
const { addHistory } = require('./utils/booking-history');

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Token',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS'
};

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: CORS_HEADERS, body: '' };
  }

  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;

  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'Supabase not configured' })
    };
  }

  const headers = {
    'apikey': SUPABASE_SERVICE_KEY,
    'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
    'Content-Type': 'application/json'
  };

  try {
    // --- GET: Return bookings (all or by date) ---
    if (event.httpMethod === 'GET') {
      const params = event.queryStringParameters || {};
      // Public: the booking hours the pages show (no client data).
      if (params.hours) return { statusCode: 200, headers: { ...CORS_HEADERS, 'Cache-Control': 'no-store' }, body: JSON.stringify({ hours: await hours.load() }) };
      const wantsAll = !params.date || params.date === 'all';
      if (wantsAll) {
        const auth = requireAdmin(event);
        if (!auth.authorized) return { statusCode: 401, headers: CORS_HEADERS, body: JSON.stringify({ error: auth.error }) };
      } else if (!/^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
        return { statusCode: 400, headers: CORS_HEADERS, body: JSON.stringify({ error: 'Bad date' }) };
      }
      const dateFilter = !wantsAll ? `&date=eq.${params.date}` : '';
      const resp = await fetch(
        `${SUPABASE_URL}/rest/v1/meetings?select=*&order=date.asc,time.asc${dateFilter}`,
        { headers }
      );
      const rows = await resp.json();
      // Map snake_case DB → camelCase for the portal
      // Public callers (the booking page) only learn which times are taken, never who booked.
      const meetings = Array.isArray(rows) && !wantsAll ? rows.map(m => ({ date: m.date, time: m.time, status: m.status })) : Array.isArray(rows) ? rows.map(m => ({
        id:          m.id,
        clientId:    m.client_id,
        clientName:  m.client_name,
        clientEmail: m.client_email,
        clientPhone: m.client_phone,
        service:     m.service,
        type:        m.type,
        date:        m.date,
        time:        m.time,
        status:      m.status,
        source:      m.source,
        outcome:     m.outcome,
        notes:       m.notes,
        callLink:    m.zoom_link,
        createdAt:   m.created_at
      })) : [];
      return {
        statusCode: 200,
        headers: CORS_HEADERS,
        body: JSON.stringify({ success: true, meetings })
      };
    }

    // --- POST: Create booking ---
    if (event.httpMethod === 'POST') {
      const meetingData = JSON.parse(event.body || '{}');

      // Public bookings: only inside the saved booking hours (utils/booking-hours), and 30 minutes apart (15-minute call + 15-minute gap).
      if (meetingData.source === 'booking_page' && meetingData.date && meetingData.time) {
        const why = await hours.problem(meetingData.date, meetingData.time);
        if (why) return { statusCode: 400, headers: CORS_HEADERS, body: JSON.stringify({ error: why, message: why }) };
        const dayResp = await fetch(`${SUPABASE_URL}/rest/v1/meetings?date=eq.${meetingData.date}&status=${notify.HOLDS}&select=time`, { headers });
        const day = await dayResp.json();
        if (Array.isArray(day) && invite.tooClose(day.map((d) => d.time), meetingData.time)) {
          return { statusCode: 409, headers: CORS_HEADERS, body: JSON.stringify({ error: 'Time slot conflict', message: `The ${meetingData.time} slot on ${meetingData.date} is already booked.` }) };
        }
      }
      // Check for time slot conflict
      if (meetingData.date && meetingData.time) {
        const conflictResp = await fetch(
          `${SUPABASE_URL}/rest/v1/meetings?date=eq.${meetingData.date}&time=eq.${encodeURIComponent(meetingData.time)}&status=${notify.HOLDS}&select=id`,
          { headers }
        );
        const conflicts = await conflictResp.json();
        if (conflicts?.length > 0) {
          return {
            statusCode: 409,
            headers: CORS_HEADERS,
            body: JSON.stringify({
              error: 'Time slot conflict',
              message: `The ${meetingData.time} slot on ${meetingData.date} is already booked.`
            })
          };
        }
      }

      // Map camelCase portal fields → snake_case DB columns
      const dbRecord = {
        client_name:  meetingData.clientName  || meetingData.client_name  || null,
        client_email: meetingData.clientEmail || meetingData.client_email || null,
        client_phone: meetingData.clientPhone || meetingData.client_phone || null,
        client_id:    meetingData.clientId    || meetingData.client_id    || null,
        intake_id:    meetingData.intakeId    || meetingData.intake_id    || null,
        service:      meetingData.service     || null,
        type:         meetingData.type        || 'zoom',
        date:         meetingData.date        || null,
        time:         meetingData.time        || null,
        notes:        meetingData.notes       || null,
        // Public bookings wait for Faren to confirm them (popup on his Mac, or the calendar).
        status:       meetingData.source === 'booking_page' ? 'pending' : (meetingData.status || 'scheduled'),
        source:       meetingData.source      || 'manual',
        outcome:      null,
        created_at:   new Date().toISOString()
      };

      // Record: how this booking started, and whether this person already had another call on the books.
      let earlier = [];
      const digits10 = String(dbRecord.client_phone || '').replace(/\D/g, '').slice(-10);
      if (dbRecord.source === 'booking_page' && digits10.length === 10) {
        const today = new Date().toISOString().slice(0, 10);
        const prior = await fetch(`${SUPABASE_URL}/rest/v1/meetings?client_phone=like.*${digits10}&status=${notify.HOLDS}&date=gte.${today}&select=id,date,time`, { headers }).then((r) => r.json()).catch(() => []);
        earlier = Array.isArray(prior) ? prior.map((p) => ({ id: p.id, date: p.date, time: p.time })) : [];
      }
      dbRecord.metadata = addHistory({}, earlier.length ? 'rebooked' : 'requested', dbRecord.source === 'booking_page' ? 'client' : 'owner', earlier.length ? { also_booked: earlier } : {});

      if (dbRecord.type === 'zoom' || dbRecord.type === 'video') {
        dbRecord.zoom_link = invite.clientLink(invite.makeRoom(), dbRecord.date, dbRecord.time, dbRecord.client_name);
      }

      // Insert meeting
      const resp = await fetch(`${SUPABASE_URL}/rest/v1/meetings`, {
        method: 'POST',
        headers: { ...headers, 'Prefer': 'return=representation' },
        body: JSON.stringify(dbRecord)
      });

      if (!resp.ok) {
        const errBody = await resp.text();
        throw new Error(`Booking save failed: ${resp.status} - ${errBody}`);
      }

      const [meeting] = await resp.json();

      // Auto-create CRM contact if booked from public page
      if (dbRecord.source === 'booking_page' && dbRecord.client_phone) {
        const phone = dbRecord.client_phone.replace(/\D/g,'');
        const cleanPhone = phone.length === 10 ? `+1${phone}` : phone.length === 11 ? `+${phone}` : dbRecord.client_phone;
        const nameParts = (dbRecord.client_name || '').split(' ');
        // Check existing
        const existing = await fetch(`${SUPABASE_URL}/rest/v1/crm_contacts?phone=eq.${encodeURIComponent(cleanPhone)}&select=id&limit=1`, { headers });
        const contacts = await existing.json();
        if (!contacts?.length) {
          await fetch(`${SUPABASE_URL}/rest/v1/crm_contacts`, {
            method: 'POST',
            headers: { ...headers, 'Prefer': 'return=minimal' },
            body: JSON.stringify({
              phone: cleanPhone,
              first_name: nameParts[0] || null,
              last_name: nameParts.slice(1).join(' ') || null,
              email: dbRecord.client_email || null,
              source: 'booking_page',
              status: 'qualified',
              lead_score: 8,
              bant_need: dbRecord.service || null,
              last_activity_at: new Date().toISOString()
            })
          }).catch(() => {});
        } else {
          // Update existing contact
          await fetch(`${SUPABASE_URL}/rest/v1/crm_contacts?id=eq.${contacts[0].id}`, {
            method: 'PATCH',
            headers: { ...headers, 'Prefer': 'return=minimal' },
            body: JSON.stringify({ status: 'qualified', lead_score: 8, last_activity_at: new Date().toISOString() })
          }).catch(() => {});
        }
      }

      // A public booking is a request: the client hears it's waiting for approval (no call link yet).
      // The real confirmation with the call link goes out when Faren taps Confirm (calendar-data confirm_booking).
      let inviteSent = false, textSent = false;
      if (dbRecord.source === 'booking_page' && meeting) {
        const log = (row) => fetch(`${SUPABASE_URL}/rest/v1/communications`, { method: 'POST', headers: { ...headers, 'Prefer': 'return=minimal' }, body: JSON.stringify(row) }).catch(() => {});
        const sent = await notify.requested(meeting, log);
        inviteSent = sent.emailSent; textSent = sent.textSent;
      }

      return {
        statusCode: 200,
        headers: CORS_HEADERS,
        body: JSON.stringify({ success: true, meeting, inviteSent, textSent })
      };
    }

    // --- PATCH: Update meeting (outcome, status) ---
    if (event.httpMethod === 'PATCH') {
      const auth = requireAdmin(event);
      if (!auth.authorized) return { statusCode: 401, headers: CORS_HEADERS, body: JSON.stringify({ error: auth.error }) };
      const updateData = JSON.parse(event.body || '{}');
      const meetingId = updateData.id;
      if (!meetingId) {
        return { statusCode: 400, headers: CORS_HEADERS, body: JSON.stringify({ error: 'Meeting ID required' }) };
      }

      // Only allow updating specific fields
      const allowedFields = ['outcome', 'status', 'notes', 'zoom_link'];
      if (updateData.zoom_link !== undefined && !invite.roomFromLink(updateData.zoom_link)) {
        return { statusCode: 400, headers: CORS_HEADERS, body: JSON.stringify({ error: 'Not a valid call link' }) };
      }
      const patch = {};
      for (const key of allowedFields) {
        if (updateData[key] !== undefined) patch[key] = updateData[key];
      }
      patch.updated_at = new Date().toISOString();

      const resp = await fetch(`${SUPABASE_URL}/rest/v1/meetings?id=eq.${meetingId}`, {
        method: 'PATCH',
        headers: { ...headers, 'Prefer': 'return=representation' },
        body: JSON.stringify(patch)
      });

      if (!resp.ok) {
        const errBody = await resp.text();
        throw new Error(`Meeting update failed: ${resp.status} - ${errBody}`);
      }

      const updated = await resp.json();
      return {
        statusCode: 200,
        headers: CORS_HEADERS,
        body: JSON.stringify({ success: true, meeting: updated[0] })
      };
    }

    return { statusCode: 405, headers: CORS_HEADERS, body: JSON.stringify({ error: 'Method not allowed' }) };
  } catch (err) {
    console.error('save-booking error:', err);
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: err.message || 'Booking failed' })
    };
  }
};
