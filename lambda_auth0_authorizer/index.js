const lib = require("./lib");

// Lambda function index.handler - thin wrapper around lib.authenticate
module.exports.handler = async (event) => {
  try {
    return await lib.authenticate(event);
  } catch (err) {
    console.log(err.message);
    // API Gateway maps this exact message to a 401 response.
    throw new Error("Unauthorized");
  }
};
