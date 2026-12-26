import { IconX } from "@tabler/icons-react";
import { useAuth0 } from "@auth0/auth0-react";
import classnames from "classnames";
import brandGit from "@tabler/icons/outline/brand-git.svg?url";
import gamepad from "@tabler/icons/outline/device-gamepad-2.svg?url";
import loginIcon from "@tabler/icons/outline/login.svg?url";
import logoutIcon from "@tabler/icons/outline/logout.svg?url";
import pencil from "@tabler/icons/outline/pencil.svg?url";
import MaskIcon from "./MaskIcon";

type Props = {
  isSidebarOpen: boolean;
  handleClose: () => void;
};

export default function Sidebar({ isSidebarOpen, handleClose }: Props) {
  const { user, isAuthenticated, isLoading, loginWithRedirect, logout } =
    useAuth0();

  return (
    // inert while closed, so its off-screen links can't be tabbed to.
    <div
      className={classnames({ sidebar: true, open: isSidebarOpen })}
      inert={!isSidebarOpen}
    >
      <button
        type="button"
        className="plain-button sidebar-close"
        aria-label="Close menu"
        onClick={handleClose}
      >
        <IconX size={28} />
      </button>
      <h2 className="sidebar-title">
        Xword{"\u00a0"}
        <span>SG</span> <small>Beta</small>
      </h2>
      {!isLoading && isAuthenticated && user != null && (
        <div className="sidebar-profile">
          <img src={user.picture} alt={user.name} width={48} height={48} />
          <h3>Logged in as {user.name}</h3>
        </div>
      )}
      {!isAuthenticated && !isLoading && (
        <button
          type="button"
          className="plain-button sidebar-item"
          onClick={() => loginWithRedirect()}
        >
          <MaskIcon src={loginIcon} size={26} />
          Login
        </button>
      )}
      {isAuthenticated && !isLoading && (
        <button
          type="button"
          className="plain-button sidebar-item"
          onClick={() =>
            logout({ logoutParams: { returnTo: window.location.origin } })
          }
        >
          <MaskIcon src={logoutIcon} size={26} />
          Logout
        </button>
      )}
      <a className="sidebar-item" href="/builder/">
        <MaskIcon src={pencil} size={26} />
        Make a crossword
      </a>
      <a className="sidebar-item" href="https://jeremyy.dev">
        <MaskIcon src={gamepad} size={26} />
        More games
      </a>
      <a
        className="sidebar-item"
        href="https://www.github.com/jeremyyap/xword-sg"
      >
        <MaskIcon src={brandGit} size={26} />
        Source code
      </a>
    </div>
  );
}
