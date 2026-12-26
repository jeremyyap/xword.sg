// CloudFront viewer-request function for Cryptic SG's pages: the bucket only
// has files, so send /editor to /editor/ and serve its index.html.
function handler(event) {
  var request = event.request;
  if (request.uri === "/editor") {
    return {
      statusCode: 301,
      statusDescription: "Moved Permanently",
      headers: { location: { value: "/editor/" } },
    };
  }
  if (request.uri === "/editor/") {
    request.uri = "/editor/index.html";
  }
  return request;
}
