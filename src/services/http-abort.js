'use strict';
// A canceled file transfer or disconnected client is not a server-side 5xx.
// Do not suppress other errors, even if the connection happens to be closed.
function isCanceledHttpRequest(err, req, res) {
  return ['ECONNABORTED', 'ECONNRESET', 'EPIPE'].includes(err?.code) &&
    Boolean(req?.aborted || res?.destroyed || req?.socket?.destroyed);
}
// Express sendFile reports this exact error from onaborted, even before the
// socket's destroyed flag is observable. Restrict this exception to its callback.
function isCanceledFileTransfer(err) {
  return err?.code === 'ECONNABORTED' && err?.message === 'Request aborted';
}
module.exports = { isCanceledHttpRequest, isCanceledFileTransfer };
