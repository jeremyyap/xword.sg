import { sha256Hex } from "./api";

export class ApiError extends Error {
  status: number;
  errors: string[];
  constructor(status: number, message: string, errors: string[] = []) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

// Calls to the editors' APIs, which take the Auth0 access token in
// X-Auth-Token (CloudFront uses Authorization to sign its own requests).
export const createRequest =
  (baseUrl: string, getToken: () => Promise<string | undefined>) =>
  async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const token = await getToken();
    if (!token) {
      throw new ApiError(401, "Log in first.");
    }
    const headers: Record<string, string> = {
      Accept: "application/json",
      "X-Auth-Token": token,
    };
    let text: string | undefined;
    if (body !== undefined) {
      text = JSON.stringify(body);
      headers["Content-Type"] = "application/json";
      // CloudFront signs requests to the function URL and needs the hash.
      headers["x-amz-content-sha256"] = await sha256Hex(text);
    }
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: text,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new ApiError(
        response.status,
        data.error ?? `The request failed (${response.status}).`,
        data.errors ?? [],
      );
    }
    return data as T;
  };
