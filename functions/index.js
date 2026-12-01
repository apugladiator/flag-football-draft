const functions = require("firebase-functions");
const admin = require("firebase-admin");
admin.initializeApp();
const ALLOWED_DIVISIONS = new Set(["boys1", "boys2", "girls1", "girls2"]);
function assignmentRound(player) {
  const raw = player.preDraftAssignment ? player.round : player.draftPickRound;
  if (raw === null || raw === undefined || String(raw).trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}
function roundOrder(players, settings, teams, round) {
  const saved = Array.isArray(settings.round1Order) ? settings.round1Order : [];
  const base = saved.filter(id => teams.some(team => team.id === id));
  const totals = new Map(teams.map(team => [team.id, 0]));
  if (round > 1) for (const player of players) {
    const assigned = assignmentRound(player);
    if (player.team && assigned !== null && assigned < round) totals.set(player.team, (totals.get(player.team) || 0) + (Number(player.assessment) || 0));
  }
  const originalIndex = new Map(base.map((id, i) => [id, i]));
  const ordered = round === 1 ? base : [...base].sort((a, b) => (totals.get(a) || 0) - (totals.get(b) || 0) || originalIndex.get(a) - originalIndex.get(b));
  const skipped = new Set(players.filter(p => p.preDraftAssignment && p.team && assignmentRound(p) === round).map(p => p.team));
  return ordered.filter(id => !skipped.has(id));
}
function advanceDraft(players, settings, teams, draft) {
  if (players.every(p => p.team)) { draft.status = "complete"; return; }
  let round = Number(draft.currentRound || 1) + 1, order = [];
  while (round <= players.length + 1 && !order.length) { order = roundOrder(players, settings, teams, round); if (!order.length) round++; }
  if (!order.length) { draft.status = "complete"; return; }
  draft.currentRound = round; draft.currentOrder = order; draft.pickIndex = 0;
}
exports.recordDraftPick = functions.https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError("unauthenticated", "Sign in before making a draft pick.");
  const division = String(data && data.division || ""), bib = String(data && data.bib || "").trim();
  if (!ALLOWED_DIVISIONS.has(division) || !bib) throw new functions.https.HttpsError("invalid-argument", "A valid division and player bib number are required.");
  const uid = context.auth.uid, root = admin.firestore().collection("divisions").doc(division);
  const stateRef = root.collection("state").doc("current"), memberRef = root.collection("members").doc(uid);
  return admin.firestore().runTransaction(async tx => {
    const [stateSnap, memberSnap, teamsSnap] = await Promise.all([tx.get(stateRef), tx.get(memberRef), tx.get(root.collection("teams"))]);
    if (!stateSnap.exists) throw new functions.https.HttpsError("failed-precondition", "This division has no published player data.");
    if (!memberSnap.exists) throw new functions.https.HttpsError("permission-denied", "Join a team before making a draft pick.");
    const member = memberSnap.data(), teamId = member.teamId;
    if (!teamId) throw new functions.https.HttpsError("permission-denied", "Your account is not assigned to a team.");
    const teamDoc = teamsSnap.docs.find(doc => doc.id === teamId);
    if (!teamDoc || !(teamDoc.data().coaches || []).includes(uid)) throw new functions.https.HttpsError("permission-denied", "Your team membership could not be verified.");
    const teams = teamsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    const state = stateSnap.data(), players = Array.isArray(state.players) ? state.players.map(p => ({ ...p })) : [];
    const settings = { ...(state.settings || {}) }, draft = { ...(settings.draft || {}) };
    if (draft.status !== "active") throw new functions.https.HttpsError("failed-precondition", "The draft is not currently active.");
    if (!Array.isArray(draft.currentOrder) || !draft.currentOrder.length || draft.currentOrder[draft.pickIndex] !== teamId) throw new functions.https.HttpsError("permission-denied", "It is not your team's turn to draft.");
    const index = players.findIndex(p => String(p.bib) === bib);
    if (index < 0) throw new functions.https.HttpsError("not-found", "That player was not found in this division.");
    const player = players[index];
    if (player.team) throw new functions.https.HttpsError("already-exists", "That player has already been assigned.");
    player.team = teamId; player.draftPickRound = Number(draft.currentRound);
    draft.picks = Array.isArray(draft.picks) ? [...draft.picks] : [];
    draft.picks.push({ round: Number(draft.currentRound), pick: draft.picks.length + 1, roundPick: Number(draft.pickIndex) + 1, teamId, bib: player.bib, assessment: Number(player.assessment) || 0, recordedAt: new Date().toISOString(), recordedBy: uid });
    draft.pickIndex = Number(draft.pickIndex) + 1;
    if (draft.pickIndex >= draft.currentOrder.length) advanceDraft(players, settings, teams, draft);
    settings.draft = draft;
    tx.update(stateRef, { players, settings, updatedAt: admin.firestore.FieldValue.serverTimestamp(), updatedBy: uid });
    return { success: true, teamId, bib, status: draft.status };
  });
});
