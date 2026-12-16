import { useEffect } from "react";
import { T, useContent, useList } from "../editable";
import { SignInForm } from "../components/admin/SignInPage";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import Icon, { type IconName } from "../components/Icon";
import LogoMark from "../components/LogoMark";
import { Picture } from "../picture";

const MARKS: IconName[] = ["bookings", "tag", "people"];

/**
 * The owner's and the admins' door, in two halves: the room on the left and
 * what is behind the door written out beside it, the form on the working
 * palette at the right. Guests have their own door, at /sign-in.
 */
export default function AdminSignIn() {
  const lines = useList<string>("pages.admin.signin.lines");
  // The next screen is the overview: fetch its file while the owner types.
  useEffect(() => {
    void import("./AdminOverview");
  }, []);
  return (
    <div className="grid min-h-svh bg-ground font-body text-ink lg:grid-cols-[1.1fr_1fr]">
      <div className="relative flex min-h-[22rem] items-end overflow-hidden p-6 md:p-10 lg:min-h-svh">
        <Picture src="/images/about.webp" alt={useContent("pages.admin.signin.photo_alt")} loading="eager" className="absolute inset-0 h-full w-full object-cover" />
        <div className="relative w-full max-w-md rounded border border-[var(--frame)] bg-[var(--frame-solid)] p-6 text-[var(--on-photo)] [text-shadow:0_0_2px_var(--frame-shadow),0_0_10px_var(--frame-shadow)]">
          <span className="inline-flex items-center gap-2 font-display text-lg tracking-tight"><LogoMark className="h-7 w-7" /><T k="site.name" /></span>
          <ul className="mt-6 flex flex-col gap-3 border-t border-[var(--frame)] pt-5 text-sm">
            {lines.map((_, i) => (
              <li key={i} className="flex items-center gap-3">
                <Icon name={MARKS[i % MARKS.length]} size={16} /><T k={`pages.admin.signin.lines.${i}`} />
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div data-dashboard="true" className="flex items-center justify-center bg-ground p-6 md:p-10">
        <Card className="w-full max-w-sm shadow-xs">
          <CardHeader className="text-center">
            <CardTitle className="font-body text-xl"><T k="pages.admin.signin.title" /></CardTitle>
            <CardDescription><T k="pages.admin.signin.description" /></CardDescription>
          </CardHeader>
          <CardContent>
            <SignInForm to="/admin" roles={[["admin", useContent("pages.admin.signin.role")]]} note={<T k="pages.admin.signin.note" />} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
