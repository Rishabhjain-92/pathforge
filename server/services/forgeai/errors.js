class MentorError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function requireThat(condition, status, message) {
  if (!condition) throw new MentorError(status, message);
}
module.exports = { MentorError, requireThat };
