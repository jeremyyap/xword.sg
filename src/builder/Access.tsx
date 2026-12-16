import { useAuth0 } from "@auth0/auth0-react";
import { type ReactNode, useEffect, useState } from "react";
import { ApiError, devToken, useBuilderApi } from "./api";
import BuilderApp from "./BuilderApp";

const BUILDER_URL = `${window.location.origin}/builder/`;

// The builder is only for its editors: log in, then the API says whether
// this account is one (BUILDER_ADMINS in terraform/builder.tf).
export default function Access() {
  const { isLoading, isAuthenticated, loginWithRedirect, logout, user } =
    useAuth0();
  const api = useBuilderApi();
  const signedIn = devToken() !== null || isAuthenticated;
  const [me, setMe] = useState<{ sub: string; admin: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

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
            e instanceof ApiError ? e.message : "The builder can't be reached.",
          ),
      );
    return () => {
      current = false;
    };
  }, [signedIn, api]);

  const logOut = () => logout({ logoutParams: { returnTo: BUILDER_URL } });

  if (!signedIn) {
    return (
      <Gate>
        {isLoading ? (
          <p>Checking your login…</p>
        ) : (
          <>
            <p>The builder is for xwordsg&rsquo;s puzzle editors.</p>
            <button
              type="button"
              className="plain-button back-to-latest"
              onClick={() =>
                loginWithRedirect({
                  authorizationParams: { redirect_uri: BUILDER_URL },
                })
              }
            >
              Log in
            </button>
          </>
        )}
      </Gate>
    );
  }
  if (error) {
    return (
      <Gate>
        <p className="builder-error">{error}</p>
        <button
          type="button"
          className="plain-button link-button"
          onClick={logOut}
        >
          Log out
        </button>
      </Gate>
    );
  }
  if (!me) {
    return (
      <Gate>
        <p>Checking your access…</p>
      </Gate>
    );
  }
  if (!me.admin) {
    return (
      <Gate>
        <p>
          {user?.email ? `${user.email} isn't` : "This account isn't"} set up to
          use the builder yet. Its account ID is:
        </p>
        <p className="builder-account-id">
          <code>{me.sub}</code>{" "}
          <button
            type="button"
            className="plain-button builder-tool"
            onClick={() =>
              navigator.clipboard.writeText(me.sub).then(() => setCopied(true))
            }
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </p>
        <p className="builder-note">
          To allow it, add the ID to BUILDER_ADMINS and deploy.
        </p>
        <button
          type="button"
          className="plain-button link-button"
          onClick={logOut}
        >
          Log out
        </button>
      </Gate>
    );
  }
  return (
    <BuilderApp api={api} account={user?.email ?? me.sub} onLogOut={logOut} />
  );
}

function Gate({ children }: { children: ReactNode }) {
  return (
    <div className="builder builder-gate">
      <header className="builder-header">
        <div className="header-title builder-title">
          xword<span>sg</span> <small>builder</small>
        </div>
      </header>
      <section className="builder-gate-body">{children}</section>
    </div>
  );
}
