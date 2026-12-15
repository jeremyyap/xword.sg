import {
  IconX,
  IconBrandGit,
  IconMail,
  IconLogin,
  IconLogout,
} from "@tabler/icons-react";
import { useAuth0 } from "@auth0/auth0-react";
import classnames from "classnames";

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
        className="plain-button"
        aria-label="Close menu"
        onClick={handleClose}
        style={{ position: "absolute", top: 8, right: 8 }}
      >
        <IconX size={40} />
      </button>
      <h2>xword.sg (Beta)</h2>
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
          <IconLogin size={32} />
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
          <IconLogout size={32} />
          Logout
        </button>
      )}
      <a
        className="sidebar-item"
        href="https://www.github.com/jeremyyap/xword.sg"
      >
        <IconBrandGit size={32} />
        Source code
      </a>
      <a className="sidebar-item" href="mailto:jeremy.yapjl@gmail.com">
        <IconMail size={32} />
        Contact
      </a>
    </div>
  );
}
