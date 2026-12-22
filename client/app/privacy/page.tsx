import type { Metadata } from "next";
import type { ReactNode } from "react";
import PageWrapper from "@/components/PageWrapper";
import { SOURCE_URL } from "@/components/shell/SiteFooter";

export const metadata: Metadata = {
  title: "Privacy | PongHub",
};

// The owner reviews every line (#422): it says what the code stores and where.
// What backs each claim is in docs/accounts.md and lib/server/accounts/betterAuth.ts.

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

const LIST = "flex list-disc flex-col gap-2 pl-5 marker:text-muted-foreground";

/** What PongHub keeps about people, and where, in plain words. Public with the accounts toggle off too. */
export default function PrivacyPage() {
  return (
    <PageWrapper title="Privacy" className="max-w-2xl">
      <div className="flex flex-col gap-8 break-words text-pretty">
        <Section id="stores" title="What PongHub stores">
          <p>Matches, players, ratings and tournaments belong to a league. Anyone can read them, signed in or not.</p>
          <p>An account adds:</p>
          <ul className={LIST}>
            <li>Your name and email address.</li>
            <li>A hash of your password if you sign up with email. The password itself is never stored.</li>
            <li>
              How you sign in: your id at Google, Microsoft or GitHub, and the sign-in tokens they give PongHub. PongHub
              uses the GitHub token only to show your GitHub name in Settings.
            </li>
            <li>The leagues you are in, your role in each and the player you play as.</li>
            <li>For each sign-in session: the IP address and the browser name of the device.</li>
            <li>Counts of wrong passwords, wrong invite codes and requests per IP address, to slow down guessing.</li>
          </ul>
          <p>
            PongHub doesn&apos;t sell your data, show ads or track you across other sites. Vercel counts page views and
            load times without cookies.
          </p>
        </Section>

        <Section id="who-sees" title="Who sees what">
          <p>Only you see your email address. Nobody else in PongHub can, admins included.</p>
          <p>
            A league&apos;s admins see your name, your role in the league and the player you play as. Site admins, who run
            PongHub, can see the same in every league.
          </p>
        </Section>

        <Section id="providers" title="What each sign-in provider shares">
          <p>
            PongHub asks for your basic profile and email address, nothing else. It can&apos;t read your mail, files,
            contacts or repositories, or act for you.
          </p>
          <ul className={LIST}>
            <li>
              <strong className="font-semibold">Google:</strong> your name, email address, whether Google has verified the
              email, your Google id and the address of your profile picture. PongHub saves the picture&apos;s address and
              doesn&apos;t show it.
            </li>
            <li>
              <strong className="font-semibold">Microsoft:</strong> your name, email address and Microsoft id, from a
              personal or a work account. PongHub never treats a Microsoft email as verified, so a Microsoft sign-in
              never joins an existing account by email.
            </li>
            <li>
              <strong className="font-semibold">GitHub:</strong> your name, your email addresses, your GitHub id and the
              address of your profile picture, which PongHub saves and doesn&apos;t show.
            </li>
          </ul>
        </Section>

        <Section id="where" title="Where it is stored">
          <ul className={LIST}>
            <li>
              <strong className="font-semibold">Vercel</strong> runs the app. It handles every request and keeps its
              own records of them.
            </li>
            <li>
              <strong className="font-semibold">Neon</strong> (Postgres) holds the account: name, email, password hash,
              sign-in methods, sessions and request counts.
            </li>
            <li>
              <strong className="font-semibold">Upstash</strong> (Redis) holds the leagues: matches, players, seasons,
              tournaments, who is in which league with which role, and counts of wrong attempts.
            </li>
            <li>
              <strong className="font-semibold">Resend</strong> sends the emails to confirm an address and to reset a
              password. It gets the address and the message.
            </li>
            <li>
              <strong className="font-semibold">Your device</strong> keeps a session cookie while you are signed in. It
              also keeps your theme and, if you sign in with the shared access code, a token for it.
            </li>
          </ul>
        </Section>

        <Section id="delete" title="Delete your account">
          <p>
            Open Settings from the account menu, then Privacy. Download your data gives you a copy as a file. Delete account asks for your
            password, or, if you sign in without one, that you signed in within the last day. It removes:
          </p>
          <ul className={LIST}>
            <li>Your email address, password hash and sign-in methods.</li>
            <li>Every session, so you are signed out everywhere.</li>
            <li>Your places in leagues.</li>
          </ul>
          <p>
            Once the account is deleted, PongHub sends one email to its address saying when it was deleted, so a deletion you did not
            make does not go unnoticed. If it was not you, use the contact below. An account with no email address gets none.
          </p>
          <p>
            The matches you played stay. Your player stays in the league&apos;s match history, ratings and tournaments with your
            name, and leaves the Leaderboard and the Players page. To change that, use the contact below.
          </p>
        </Section>

        <Section id="contact" title="Contact">
          <p>Your league&apos;s admin can answer questions about the league.</p>
          <p>
            For anything else, open an issue on{" "}
            <a href={`${SOURCE_URL}/issues`} className="font-medium text-highlight underline underline-offset-4">
              PongHub&apos;s GitHub page
            </a>
            . Issues are public, so leave out your email address and anything else private, and say which league you play in.
          </p>
        </Section>
      </div>
    </PageWrapper>
  );
}
