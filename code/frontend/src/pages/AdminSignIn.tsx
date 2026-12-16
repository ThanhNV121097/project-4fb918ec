import { useContent } from "../editable";
import SignInPage from "../components/admin/SignInPage";

/** The owner's and the admins' door. Guests have their own, at /sign-in. */
export default function AdminSignIn() {
  return (
    <SignInPage
      title={useContent("pages.admin.signin.title")}
      description={useContent("pages.admin.signin.description")}
      note={useContent("pages.admin.signin.note")}
      brand={useContent("site.name")}
      roles={[["admin", useContent("pages.admin.signin.role")]]}
      to="/admin"
    />
  );
}
