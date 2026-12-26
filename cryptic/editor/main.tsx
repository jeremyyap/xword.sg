import React from "react";
import ReactDOM from "react-dom/client";
import { Auth0Provider } from "@auth0/auth0-react";
import { AUTH0_AUDIENCE } from "../../src/config";
import Access from "../../src/cryptic/editor/Access";
import "@fontsource/caprasimo";
import "@fontsource-variable/figtree";
import "../../src/cryptic/cryptic.css";
import "../../src/cryptic/editor/editor.css";

// The same Auth0 application as Xword SG (terraform/auth0.tf).
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Auth0Provider
      domain="dev-wzadxrbi8nvn8iuk.us.auth0.com"
      clientId="Dk9lHROKspMALCwC2yQuXq6ghQLoJxyQ"
      authorizationParams={{
        audience: AUTH0_AUDIENCE,
        redirect_uri: `${window.location.origin}/editor/`,
      }}
    >
      <Access />
    </Auth0Provider>
  </React.StrictMode>,
);
