// CloudFront viewer-request function for the site's own pages: the bucket
// only has files, so send /builder to /builder/ and serve its
// index.html. Everything else passes through unchanged.
function handler(event) {
  var request = event.request;
  if (request.uri === "/builder") {
    return {
      statusCode: 301,
      statusDescription: "Moved Permanently",
      headers: { location: { value: "/builder/" } },
    };
  }
  if (request.uri === "/builder/") {
    request.uri = "/builder/index.html";
  }
  return request;
}
