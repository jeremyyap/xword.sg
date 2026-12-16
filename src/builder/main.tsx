import React from "react";
import ReactDOM from "react-dom/client";
import { Auth0Provider } from "@auth0/auth0-react";
import Access from "./Access";
import { AUTH0_AUDIENCE } from "../config";
import "@fontsource-variable/space-grotesk";
import "../index.css";
import "./builder.css";

// Auth0: the builder is only for logged-in editors (see Access).
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Auth0Provider
      domain="dev-wzadxrbi8nvn8iuk.us.auth0.com"
      clientId="Dk9lHROKspMALCwC2yQuXq6ghQLoJxyQ"
      authorizationParams={{
        audience: AUTH0_AUDIENCE,
        redirect_uri: `${window.location.origin}/builder/`,
      }}
    >
      <Access />
    </Auth0Provider>
  </React.StrictMode>,
);
