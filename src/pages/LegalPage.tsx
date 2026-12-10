import { Link } from 'react-router-dom'

const copy = {
  terms: {
    title: 'Terms',
    lead: 'Semest is a place to keep your own grades. These terms cover using the account.',
    sections: [
      {
        heading: 'Your account',
        body: 'You need an email address and a password of at least 10 characters, mixing letters and numbers. You are responsible for keeping that password to yourself.',
      },
      {
        heading: 'Your grades',
        body: 'The modules, semesters, and degrees you enter belong to you. Semest stores them so you can come back to them. Do not upload someone else’s private academic record without their permission.',
      },
      {
        heading: 'The service',
        body: 'Semest is offered as a study tool. A GPA here is a calculation from the grades you enter. It is not an official transcript from your university.',
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    lead: 'Your grades stay in your account. There are no ads in the dashboard.',
    sections: [
      {
        heading: 'What is stored',
        body: 'An account stores your email, display name, degrees, semesters, modules, and grade scales. A guest calculator draft stays in this browser until you sign up.',
      },
      {
        heading: 'Who can see it',
        body: 'Your grades are visible to you when you are signed in. A preset is public only if you choose to publish it. Semest does not sell your academic record.',
      },
      {
        heading: 'Sign-in with Google',
        body: 'If you continue with Google, Google confirms your email address. Semest does not receive your Google password.',
      },
    ],
  },
} as const

export default function LegalPage({ kind }: { kind: 'terms' | 'privacy' }) {
  const page = copy[kind]
  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6 sm:py-16">
      <title>{`${page.title} · Semest`}</title>
      <p className="text-sm text-muted-foreground">
        <Link to="/auth?tab=signup" className="underline underline-offset-2 hover:text-foreground">
          Back to sign up
        </Link>
      </p>
      <h1 className="mt-6 font-display text-5xl font-semibold tracking-tight">{page.title}</h1>
      <p className="mt-4 text-sm text-muted-foreground">{page.lead}</p>
      <div className="mt-10 space-y-8">
        {page.sections.map((section) => (
          <section key={section.heading}>
            <h2 className="text-lg font-semibold">{section.heading}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{section.body}</p>
          </section>
        ))}
      </div>
    </div>
  )
}
