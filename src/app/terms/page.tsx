import type { Metadata } from "next"
import Link from "next/link"
import { LegalContact, LegalPage, LegalSection, legal } from "@/features/legal/legal-page"
import { BILLING_PERIOD_DAYS } from "@/lib/plans"

export const metadata: Metadata = {
  title: "Terms and Conditions",
  description: `The terms that apply to using ${legal.appName}.`,
}

const { appName, entity } = legal

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms and Conditions"
      intro={
        <p>
          These terms are the agreement between you and {entity} (&quot;we&quot;, &quot;us&quot;)
          for using {appName}. By creating a workspace or an account, you agree to them. If you
          are accepting for a business, you confirm you are allowed to do so.
        </p>
      }
    >
      <LegalSection title="The service">
        <p>
          {appName} is a customer relationship management service that a business can run under
          its own name, logo, colours and domain. A <strong>workspace</strong> is one business&apos;s
          private area. The person who creates it is its <strong>owner</strong>; the people they
          invite are its <strong>members</strong>.
        </p>
      </LegalSection>

      <LegalSection title="Your account">
        <ul>
          <li>Give accurate information, and keep your password to yourself.</li>
          <li>You are responsible for what happens under your account.</li>
          <li>Tell us promptly if you believe someone else has accessed it.</li>
          <li>You must be at least 18 and able to enter a contract.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Workspace owners">
        <p>The owner of a workspace is responsible for:</p>
        <ul>
          <li>who is invited, and the role each person is given;</li>
          <li>
            the data put into the workspace, including having a lawful basis to hold other
            people&apos;s personal information and giving them any notice the law requires;
          </li>
          <li>how the workspace is branded, including having the right to use any name, logo or domain applied to it;</li>
          <li>their own customers and team: when you offer the service under your brand, you are their point of contact.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Plans and payment">
        <ul>
          <li>
            Plans are paid in advance through Razorpay. Each payment covers{" "}
            <strong>{BILLING_PERIOD_DAYS} days</strong> of one workspace on the chosen plan.
          </li>
          <li>
            <strong>Nothing renews automatically.</strong> We do not store your payment method or
            charge you again. To continue, you pay for another period.
          </li>
          <li>
            If a paid period ends without a new payment, the workspace moves to the limits of
            the Starter plan. Nothing is deleted, but you cannot add beyond those limits until
            you pay again.
          </li>
          <li>Prices are shown before you pay and may include applicable taxes.</li>
          <li>
            We may change prices for future periods. A period you have already paid for is not
            affected.
          </li>
          <li>
            Payments are for a period of access and are not refunded once the period has
            started, except where the law requires a refund or the service was unavailable
            because of our fault. Write to <LegalContact /> if you believe you were charged in
            error.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Acceptable use">
        <p>You agree not to:</p>
        <ul>
          <li>break the law, or store or send unlawful, infringing or harmful material;</li>
          <li>send spam, or contact people who have not agreed to hear from you where consent is required;</li>
          <li>try to access another workspace, or test or bypass our security;</li>
          <li>overload the service or interfere with others&apos; use of it;</li>
          <li>copy, resell or reverse engineer the service, except offering your own workspace to your team and clients under your brand as the service is designed for;</li>
          <li>brand a workspace in a way that impersonates another person or business.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Your data">
        <p>
          You own the data you put into your workspace. You give us permission to store and
          process it only to provide and support the service. How we handle personal information
          is described in the{" "}
          <Link href="/privacy" className="font-medium text-foreground underline underline-offset-4">
            Privacy Policy
          </Link>
          . You can export your contacts at any time.
        </p>
      </LegalSection>

      <LegalSection title="Our service and brand">
        <p>
          We own {appName}, its software and its design. These terms give you a right to use the
          service, not ownership of it. The {appName} name and logo are ours; a white-label
          workspace does not give you rights in them.
        </p>
      </LegalSection>

      <LegalSection title="Availability and changes">
        <p>
          We work to keep {appName} available and secure, but we do not promise it will be
          uninterrupted or free of faults. We may add, change or remove features. If we remove
          something you have paid for and rely on, we will give reasonable notice.
        </p>
      </LegalSection>

      <LegalSection title="Suspension and ending">
        <ul>
          <li>You can stop using {appName} at any time and ask us to delete your workspace.</li>
          <li>
            We may suspend or close a workspace that breaks these terms, puts others at risk, or
            where the law requires it. Where we reasonably can, we tell you first and give you a
            chance to fix the problem.
          </li>
          <li>When a workspace is closed, its data is deleted after a reasonable period in which you can export it, unless the law requires us to keep it.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Warranties and liability">
        <p>
          The service is provided &quot;as is&quot;. To the extent the law allows, we exclude
          implied warranties, and we are not liable for indirect or consequential loss, lost
          profit, or lost data that you could have exported. Our total liability to you in any
          twelve months is limited to the amount you paid us for the service in that period.
          Nothing in these terms limits liability that cannot be limited by law.
        </p>
        <p>
          You agree to cover our reasonable losses arising from your data, your branding of a
          workspace, or your breach of these terms.
        </p>
      </LegalSection>

      <LegalSection title="Governing law">
        <p>
          These terms are governed by the laws of India. Disputes are subject to the courts of
          the place where {entity} is registered, unless the law gives you the right to bring a
          claim elsewhere.
        </p>
      </LegalSection>

      <LegalSection title="Changes to these terms">
        <p>
          When these terms change, we update the date at the top. If a change is significant, we
          tell workspace owners by email before it takes effect. Continuing to use {appName}
          after that means you accept the new terms.
        </p>
      </LegalSection>

      <LegalSection title="Contact">
        <p>
          Questions about these terms: <LegalContact />.
        </p>
      </LegalSection>
    </LegalPage>
  )
}
