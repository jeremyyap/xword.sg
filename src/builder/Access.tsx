import { useAuth0 } from "@auth0/auth0-react";
import { type ReactNode, useEffect, useState } from "react";
import { ApiError, devToken, useBuilderApi } from "./api";
import BuilderApp from "./BuilderApp";

const BUILDER_URL = `${window.location.origin}/builder/`;

// Anyone can use the builder; logging in as one of its editors
// (BUILDER_ADMINS in terraform/builder.tf) adds saving, the schedule and the
// shared word list. Everyone else gets the public builder: drafts and word
// list in their own browser, and Export to keep a puzzle.
export default function Access() {
  const { isLoading, isAuthenticated, loginWithRedirect, logout, user } =
    useAuth0();
  const api = useBuilderApi();
  const signedIn = devToken() !== null || isAuthenticated;
  const [me, setMe] = useState<{ sub: string; admin: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  const logIn = () =>
    loginWithRedirect({ authorizationParams: { redirect_uri: BUILDER_URL } });
  const logOut = () => logout({ logoutParams: { returnTo: BUILDER_URL } });

  // Wait to know which builder to show, rather than switch under the user.
  if (!signedIn && isLoading) {
    return (
      <Gate>
        <p>Loading…</p>
      </Gate>
    );
  }
  if (!signedIn) {
    return <BuilderApp api={null} account={null} onLogIn={logIn} />;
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
  const account = user?.email ?? me.sub;
  if (!me.admin) {
    // Logged in but not an editor: the public builder, with the account ID
    // to add to BUILDER_ADMINS if it should be one.
    return (
      <BuilderApp
        api={null}
        account={account}
        accountId={me.sub}
        onLogOut={logOut}
      />
    );
  }
  return <BuilderApp api={api} account={account} onLogOut={logOut} />;
}

function Gate({ children }: { children: ReactNode }) {
  return (
    <div className="builder builder-gate">
      <header className="builder-header">
        <a
          className="header-title builder-title"
          href="/"
          title="Play today's puzzle"
        >
          Xword{"\u00a0"}
          <span>SG</span> <small>builder</small>
        </a>
      </header>
      <section className="builder-gate-body">{children}</section>
    </div>
  );
}
