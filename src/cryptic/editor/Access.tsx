import { useAuth0 } from "@auth0/auth0-react";
import { useEffect, useState, type ReactNode } from "react";
import { ApiError } from "../../apiRequest";
import { devToken, useEditorApi } from "./api";
import Editor from "./Editor";

const EDITOR_URL = `${window.location.origin}/editor/`;

// The editor is only for the accounts in BUILDER_ADMINS (terraform/), the
// same ones as Xword SG's builder. The API checks this too.
export default function Access() {
  const { isLoading, isAuthenticated, loginWithRedirect, logout, user } =
    useAuth0();
  const api = useEditorApi();
  const signedIn = devToken() !== null || isAuthenticated;
  const [me, setMe] = useState<{ sub: string; admin: boolean } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!signedIn) {
      return;
    }
    let current = true;
    api
      .me()
      .then((result) => current && setMe(result))
      .catch(
        (e) =>
          current &&
          setError(
            e instanceof ApiError ? e.message : "The editor can't be reached.",
          ),
      );
    return () => {
      current = false;
    };
  }, [signedIn, api]);

  let content: ReactNode;
  if (!signedIn) {
    content = isLoading ? (
      <p className="gate">Loading…</p>
    ) : (
      <div className="gate">
        <button
          type="button"
          className="main-button"
          onClick={() =>
            loginWithRedirect({
              authorizationParams: { redirect_uri: EDITOR_URL },
            })
          }
        >
          Log in
        </button>
      </div>
    );
  } else if (error) {
    content = <p className="gate">{error}</p>;
  } else if (!me) {
    content = <p className="gate">Checking your access…</p>;
  } else if (!me.admin) {
    content = (
      <p className="gate">
        This account isn&rsquo;t an editor. Its ID is <code>{me.sub}</code>
      </p>
    );
  } else {
    content = <Editor api={api} />;
  }

  return (
    <>
      <header className="header">
        <h1 className="sign">
          <a href="/">Cryptic SG</a>
        </h1>
      </header>
      {isAuthenticated && (
        <p className="quiet account">
          {user?.email ?? me?.sub}{" "}
          <button
            type="button"
            className="link-button"
            onClick={() => logout({ logoutParams: { returnTo: EDITOR_URL } })}
          >
            Log out
          </button>
        </p>
      )}
      <main>{content}</main>
    </>
  );
}
