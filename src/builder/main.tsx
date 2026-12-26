import React from "react";
import ReactDOM from "react-dom/client";
import { Auth0Provider } from "@auth0/auth0-react";
import Access from "./Access";
import { AUTH0_AUDIENCE, AUTH0_CLIENT_ID, AUTH0_DOMAIN } from "../config";
import { LOGIN_COOKIE_DOMAIN, joinSharedLogin } from "../sharedLogin";
import "@fontsource-variable/space-grotesk";
import "../index.css";
import "./builder.css";

joinSharedLogin(AUTH0_CLIENT_ID);

// Auth0: the builder is only for logged-in editors (see Access).
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Auth0Provider
      domain={AUTH0_DOMAIN}
      clientId={AUTH0_CLIENT_ID}
      cookieDomain={LOGIN_COOKIE_DOMAIN}
      authorizationParams={{
        audience: AUTH0_AUDIENCE,
        redirect_uri: `${window.location.origin}/builder/`,
      }}
    >
      <Access />
    </Auth0Provider>
  </React.StrictMode>,
);
