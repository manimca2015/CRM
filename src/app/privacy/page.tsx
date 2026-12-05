import type { Metadata } from "next"
import { LegalContact, LegalPage, LegalSection, legal } from "@/features/legal/legal-page"

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: `How ${legal.appName} collects, uses and protects personal information.`,
}

const { appName, entity } = legal

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro={
        <p>
          This policy explains what personal information {appName} collects, why, who it is
          shared with, and the choices you have. {appName} is operated by {entity} (&quot;we&quot;,
          &quot;us&quot;).
        </p>
      }
    >
      <LegalSection title="Two kinds of information">
        <p>
          <strong>Account information</strong> is about the people who use {appName}: the
          person who creates a workspace and the team members they invite. For this information
          we decide how it is used.
        </p>
        <p>
          <strong>Workspace data</strong> is what a workspace puts into the CRM: contacts,
          companies, deals, notes, tasks and files. The business that owns the workspace decides
          what goes in and why. We store and process it only to provide the service to that
          business. If your details are in someone&apos;s workspace and you want them changed or
          removed, ask that business; we will help them respond.
        </p>
      </LegalSection>

      <LegalSection title="What we collect">
        <ul>
          <li>
            <strong>Account details:</strong> name, email address, and a password (stored only
            as a one-way hash). If you sign in with Google, we receive your name, email address
            and profile picture from Google.
          </li>
          <li>
            <strong>Workspace settings:</strong> workspace name, address, logo, colours, and
            team members with their roles.
          </li>
          <li>
            <strong>Workspace data:</strong> the records and files a workspace adds or imports.
          </li>
          <li>
            <strong>Sign-in and security records:</strong> session identifiers, IP address and
            browser type, used to keep you signed in and to limit abuse.
          </li>
          <li>
            <strong>Payment records:</strong> the plan bought, amount, date and Razorpay&apos;s
            reference for the payment. Card, UPI and bank details are entered with Razorpay and
            never reach our servers.
          </li>
        </ul>
        <p>We do not buy personal information from data brokers.</p>
      </LegalSection>

      <LegalSection title="How we use it">
        <ul>
          <li>To provide the service: sign you in, show your workspace, and store your records.</li>
          <li>
            To send messages the service needs: invitations, sign-in links, password resets and
            payment confirmations.
          </li>
          <li>To take payment for plans and keep the records the law requires.</li>
          <li>To keep the service secure, prevent abuse, and fix faults.</li>
        </ul>
        <p>
          We do not sell personal information, and we do not use workspace data for advertising
          or to train machine-learning models.
        </p>
      </LegalSection>

      <LegalSection title="Cookies">
        <p>{appName} uses only cookies it needs to work:</p>
        <ul>
          <li>a session cookie that keeps you signed in;</li>
          <li>a cookie that remembers which workspace you last opened;</li>
          <li>a preference for light or dark appearance, stored in your browser.</li>
        </ul>
        <p>There are no advertising or cross-site tracking cookies.</p>
      </LegalSection>

      <LegalSection title="Who we share it with">
        <p>
          We use a small number of service providers to run {appName}. They process information
          only on our instructions:
        </p>
        <ul>
          <li>
            <strong>Vercel</strong> hosts the application.
          </li>
          <li>
            <strong>Neon</strong> hosts the database and file storage.
          </li>
          <li>
            <strong>Razorpay</strong> processes payments.
          </li>
          <li>
            <strong>Resend</strong> delivers email.
          </li>
          <li>
            <strong>Google</strong>, only if you choose to sign in with Google.
          </li>
        </ul>
        <p>
          Within a workspace, your name and email address are visible to other members of that
          workspace. We may disclose information when the law requires it, or to protect the
          rights and safety of our users and the service.
        </p>
      </LegalSection>

      <LegalSection title="Where it is stored and how it is protected">
        <p>
          Data is stored on our providers&apos; infrastructure, which may be located outside your
          country, including in the United States. Each workspace&apos;s data is separated from
          every other workspace&apos;s inside the database itself. Connections are encrypted,
          files are private and reached only through links that expire, and access within a
          workspace is limited by role.
        </p>
        <p>No system is perfectly secure. If a breach affects your information, we will tell you and the relevant authorities as the law requires.</p>
      </LegalSection>

      <LegalSection title="How long we keep it">
        <p>
          We keep account information while your account exists, and workspace data while the
          workspace exists. When a workspace is deleted, its records and files are deleted with
          it. Payment records are kept for as long as tax and accounting law requires.
        </p>
      </LegalSection>

      <LegalSection title="Your choices and rights">
        <p>
          Depending on where you live, you may have the right to see, correct, export or delete
          your personal information, and to object to or restrict some uses of it. Workspace
          admins can export contacts at any time. To make a request about your account, write
          to <LegalContact />. We answer within the time the law allows, and never charge for a
          reasonable request.
        </p>
      </LegalSection>

      <LegalSection title="Children">
        <p>
          {appName} is a business tool and is not directed at children. We do not knowingly
          collect information from anyone under 18.
        </p>
      </LegalSection>

      <LegalSection title="Changes to this policy">
        <p>
          When this policy changes, we update the date at the top. If a change is significant,
          we tell workspace owners by email before it takes effect.
        </p>
      </LegalSection>

      <LegalSection title="Contact">
        <p>
          Questions or complaints about privacy: <LegalContact />. {entity} is responsible for
          the information described in this policy.
        </p>
      </LegalSection>
    </LegalPage>
  )
}
