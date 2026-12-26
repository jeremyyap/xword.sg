// CloudFront viewer-request function for /api/feedback/*: passes on the
// visitor's address, which limits how much feedback one network can send. It
// replaces any address in the request, so visitors can't make one up.
function handler(event) {
  var request = event.request;
  request.headers["x-viewer-address"] = { value: event.viewer.ip };
  return request;
}
