import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import Logo from '../components/Logo.jsx'
import { ThemeToggle } from '../components/ProfileMenu.jsx'
import HeroBackdrop, { HeroCredit, useHeroMeta } from '../components/HeroBackdrop.jsx'
import '../landing.css'
import {
  IconAI, IconAlert, IconArrowRight, IconBook, IconBuilding, IconCheck, IconDonations, IconGlobe,
  IconHand, IconLock, IconMail, IconMenu, IconNeeds, IconPeople, IconShield, IconX
} from '../components/icons.jsx'

const NAV = [
  ['home', 'Home'],
  ['about', 'About Us'],
  ['how', 'How It Works'],
  ['organizations', 'Organizations'],
  ['impact', 'Our Impact'],
  ['contact', 'Contact']
]

const CONTACT_EMAIL = import.meta.env?.VITE_CONTACT_EMAIL || ''

const EXPLORE = [
  { icon: IconGlobe, title: 'About CareBridge AI', text: 'Learn how the platform coordinates child welfare support.', href: '#about' },
  { icon: IconCheck, title: 'How It Works', text: 'Understand verification, matching and administrator review.', href: '#how' },
  { icon: IconAI, title: 'AI-Powered Assistance', text: 'Explore matching, risk analysis and career guidance tools.', href: '#ai' },
  { icon: IconShield, title: 'Transparency and Trust', text: 'See how accountability and child protection guide the platform.', href: '#trust' }
]

const QUICK_ACCESS = [
  { icon: IconDonations, title: 'Donate Resources', text: 'Connect with verified needs.', toRole: 'donor' },
  { icon: IconHand, title: 'Volunteer', text: 'Contribute your skills and time.', toRole: 'volunteer' },
  { icon: IconBuilding, title: 'Organizations', text: 'Learn how organizations join and are verified.', toRole: 'organization' },
  { icon: IconNeeds, title: 'Find Support', text: 'Explore support and guidance.', toRole: 'organization' }
]

const STEPS = [
  ['Organization Verification', 'Administrators verify organizations before their needs are published.'],
  ['Need Publication', 'Verified organizations publish resource requirements, quantities and urgency.'],
  ['AI-Based Matching', 'AI may suggest suitable donors and volunteers based on skills, interests, location and availability.'],
  ['Administrator Review', 'Administrators review recommendations and make final decisions.'],
  ['Resource Coordination', 'Support is coordinated and activities are recorded for transparency.']
]

const NEEDS = [
  { icon: IconNeeds, title: 'Food', text: 'Meals, groceries and nutritional support.' },
  { icon: IconHand, title: 'Clothing', text: 'Uniforms, clothing, winter wear and bedding.' },
  { icon: IconBook, title: 'Education', text: 'Books, school fees, learning materials and laptops.' },
  { icon: IconShield, title: 'Healthcare', text: 'Medical support, check-ups, medicines and hygiene.' }
]

const AI_FEATURES = [
  ['Donor Matching', 'Surfaces potential donor matches for review using need and profile context.'],
  ['Volunteer Matching', 'Helps identify volunteer profiles that may fit an organization’s needs.'],
  ['Predictive Need Analysis', 'Can help review demand patterns when sufficient and relevant data is available.'],
  ['Fraud and Anomaly Detection', 'Flags unusual patterns for administrator investigation; a flag is not an accusation.'],
  ['RAG-Based AI Assistant', 'Provides assistance from configured knowledge resources when available.'],
  ['Career Guidance', 'Supports organizations with career and learning guidance for young people.']
]

const TRUST = [
  { icon: IconShield, title: 'Verified First', text: 'Organizations are checked by administrators.' },
  { icon: IconPeople, title: 'People Decide', text: 'AI suggests and flags. Humans make final decisions.' },
  { icon: IconLock, title: 'Children Are Protected', text: 'Public pages do not expose children’s personal information.' },
  { icon: IconCheck, title: 'Every Decision Is Recorded', text: 'Reviews and changes are maintained in an audit trail.' }
]

function SectionHeading({ id, eyebrow, title, text, centered = false }) {
  return (
    <div className={`lp-section-heading${centered ? ' is-centered' : ''}`}>
      {eyebrow && <p className="lp-eyebrow">{eyebrow}</p>}
      <h2 id={id}>{title}</h2>
      {text && <p className="lp-section-intro">{text}</p>}
    </div>
  )
}

export default function Home() {
  const { isAuthenticated, user } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const heroMeta = useHeroMeta()
  const homePath = user?.role === 'admin' ? '/admin' : '/dashboard'

  const rolePath = (role) => {
    if (!isAuthenticated) return `/register?role=${role}`
    if (user?.role === 'admin') return '/admin'
    if (role === 'donor' && user?.role === 'donor') return '/donations'
    if (role === 'volunteer' && user?.role === 'volunteer') return '/needs'
    if (role === 'organization' && user?.role === 'organization') return '/needs?new=1'
    return '/dashboard'
  }

  return (
    <div className="lp">
      <HeroBackdrop meta={heroMeta} />
      <a href="#main" className="lp-skip-link">Skip to main content</a>

      <header className="lp-header">
        <div className="lp-header-inner">
          <a className="lp-brand" href="#home" aria-label="CareBridge AI home"><Logo size={40} light showTagline /></a>
          <nav aria-label="Main" className="lp-desktop-nav">
            {NAV.map(([id, label]) => <a key={id} href={`#${id}`} className="lp-nav-link">{label}</a>)}
          </nav>
          <div className="lp-header-actions">
            <ThemeToggle className="lp-theme-toggle" />
            {isAuthenticated
              ? <Link to={homePath} className="lp-button lp-button-primary lp-header-login">Dashboard</Link>
              : <>
                  <Link to="/register" className="lp-button lp-button-outline lp-header-register">Register</Link>
                  <Link to="/login" className="lp-button lp-button-primary lp-header-login">Login</Link>
                </>}
            <button
              type="button"
              className="lp-menu-toggle"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              aria-controls="lp-mobile-menu"
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? <IconX /> : <IconMenu />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <nav id="lp-mobile-menu" aria-label="Mobile" className="lp-mobile-menu">
            {NAV.map(([id, label]) => (
              <a key={id} href={`#${id}`} className="lp-nav-link" onClick={() => setMenuOpen(false)}>{label}</a>
            ))}
            {!isAuthenticated && <Link to="/register" className="lp-mobile-register" onClick={() => setMenuOpen(false)}>Register an account</Link>}
          </nav>
        )}
      </header>

      <main id="main">
        <section id="home" className="lp-hero" aria-labelledby="lp-hero-title">
          <div className="lp-hero-inner">
            <p className="lp-hero-brand">CAREBRIDGE AI</p>
            <p className="lp-hero-kicker">Child Welfare Resource Coordination</p>
            <h1 id="lp-hero-title">Every Child Deserves to <span>Be Seen.</span></h1>
            <p className="lp-hero-subtitle">Connecting Hearts, Fulfilling Needs.</p>
            <p className="lp-hero-description">
              CareBridge AI connects verified child-care organizations with donors and volunteers to coordinate essential resources, education, healthcare and support.
            </p>
            <div className="lp-hero-actions">
              <Link to={rolePath('donor')} className="lp-button lp-button-primary">Donate Resources</Link>
              <Link to={rolePath('volunteer')} className="lp-button lp-button-outline">Become a Volunteer</Link>
              <Link to={rolePath('organization')} className="lp-button lp-button-text">Find Support</Link>
            </div>
            <HeroCredit meta={heroMeta} />
          </div>
        </section>

        <section id="explore" className="lp-section lp-section-white" aria-labelledby="lp-explore-title">
          <div className="lp-container">
            <SectionHeading id="lp-explore-title" eyebrow="Information" title="Explore CareBridge AI" centered />
            <div className="lp-explore-grid">
              {EXPLORE.map(({ icon: Icon, title, text, href }) => (
                <a key={title} className="lp-info-block" href={href}>
                  <span className="lp-small-icon"><Icon /></span>
                  <span className="lp-block-copy">
                    <span className="lp-block-title">{title}</span>
                    <span className="lp-block-text">{text}</span>
                  </span>
                  <IconArrowRight className="lp-block-arrow" />
                </a>
              ))}
            </div>
          </div>
        </section>

        <section id="organizations" className="lp-section lp-section-soft" aria-labelledby="lp-access-title">
          <div className="lp-container">
            <SectionHeading id="lp-access-title" eyebrow="Get involved" title="Quick Access" text="Choose a path to participate in the CareBridge AI community." />
            <div className="lp-quick-grid">
              {QUICK_ACCESS.map(({ icon: Icon, title, text, toRole }) => (
                <Link to={rolePath(toRole)} className="lp-quick-link" key={title}>
                  <span className="lp-small-icon"><Icon /></span>
                  <span className="lp-block-copy">
                    <span className="lp-block-title">{title}</span>
                    <span className="lp-block-text">{text}</span>
                  </span>
                  <IconArrowRight className="lp-block-arrow" />
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section id="about" className="lp-section lp-section-white" aria-labelledby="lp-about-title">
          <div className="lp-container lp-about-layout">
            <SectionHeading
              id="lp-about-title"
              eyebrow="About CareBridge AI"
              title="One Platform. Many Ways to Make a Difference."
              text="CareBridge AI is a child welfare coordination platform connecting verified organizations, donors and volunteers. AI-based matching and risk detection can assist with resource coordination and decision-making, while administrators remain responsible for final decisions."
            />
            <ul className="lp-about-points">
              <li><IconCheck /> Verified organization coordination</li>
              <li><IconCheck /> Donor and volunteer matching support</li>
              <li><IconCheck /> Transparent resource tracking</li>
            </ul>
          </div>
        </section>

        <section id="how" className="lp-section lp-section-soft" aria-labelledby="lp-how-title">
          <div className="lp-container">
            <SectionHeading id="lp-how-title" eyebrow="Our process" title="How It Works" text="A straightforward process brings verified organizations and supporters together." centered />
            <ol className="lp-process">
              {STEPS.map(([title, text], index) => (
                <li className="lp-process-step" key={title}>
                  <span className="lp-process-number">{String(index + 1).padStart(2, '0')}</span>
                  {index < STEPS.length - 1 && <span className="lp-process-line" aria-hidden="true" />}
                  <h3>{title}</h3>
                  <p>{text}</p>
                </li>
              ))}
            </ol>
            <p className="lp-process-note"><IconShield /> AI suggestions are advisory. Administrators make final decisions.</p>
          </div>
        </section>

        <section id="needs" className="lp-section lp-section-white" aria-labelledby="lp-needs-title">
          <div className="lp-container">
            <SectionHeading id="lp-needs-title" eyebrow="Areas of support" title="Supporting Every Essential Need." text="Organizations coordinate practical support through four essential categories." />
            <div className="lp-needs-grid">
              {NEEDS.map(({ icon: Icon, title, text }) => (
                <article className="lp-need-item" key={title}>
                  <span className="lp-small-icon"><Icon /></span>
                  <div><h3>{title}</h3><p>{text}</p></div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="ai" className="lp-section lp-section-soft" aria-labelledby="lp-ai-title">
          <div className="lp-container">
            <SectionHeading id="lp-ai-title" eyebrow="Responsible technology" title="AI-Powered Assistance" text="Capabilities are intended to assist people with recommendations and review. Availability depends on configuration and relevant data." />
            <div className="lp-feature-grid">
              {AI_FEATURES.map(([title, text], index) => (
                <article className="lp-feature-item" key={title}>
                  <span className="lp-feature-index">{String(index + 1).padStart(2, '0')}</span>
                  <div><h3>{title}</h3><p>{text}</p></div>
                </article>
              ))}
            </div>
            <p className="lp-ai-note"><IconAlert /> AI assists and flags. Administrators review recommendations and make final decisions.</p>
          </div>
        </section>

        <section id="trust" className="lp-section lp-section-white" aria-labelledby="lp-trust-title">
          <div className="lp-container">
            <SectionHeading id="lp-trust-title" eyebrow="Our commitments" title="Transparency and Trust" text="Accountability and child protection are central to responsible coordination." centered />
            <div className="lp-trust-grid">
              {TRUST.map(({ icon: Icon, title, text }) => (
                <article className="lp-trust-item" key={title}>
                  <span className="lp-small-icon"><Icon /></span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="impact" className="lp-impact" aria-labelledby="lp-impact-title">
          <div className="lp-container lp-impact-inner">
            <p className="lp-eyebrow">Our Impact</p>
            <h2 id="lp-impact-title">A clearer, more accountable path to support.</h2>
            <p>By bringing verification, resource coordination and human review into one process, CareBridge AI helps communities work together with greater clarity.</p>
          </div>
        </section>

        <section className="lp-cta-section" aria-labelledby="lp-cta-title">
          <div className="lp-container lp-cta-inner">
            <div>
              <p className="lp-eyebrow">Take part</p>
              <h2 id="lp-cta-title">Together, We Can Make a Difference.</h2>
              <p>Be part of a connected community supporting children through resources, education and care.</p>
            </div>
            <div className="lp-cta-actions">
              <Link to={rolePath('donor')} className="lp-button lp-button-primary">Donate Resources</Link>
              <Link to={rolePath('volunteer')} className="lp-button lp-button-outline">Become a Volunteer</Link>
              <Link to={rolePath('organization')} className="lp-button lp-button-text">Register Your Organization</Link>
            </div>
          </div>
        </section>
      </main>

      <footer id="contact" className="lp-footer">
        <div className="lp-container">
          <div className="lp-footer-grid">
            <div className="lp-footer-brand">
              <a href="#home" aria-label="CareBridge AI home"><Logo size={40} light showTagline /></a>
              <p>CareBridge AI connects verified child-care organizations with donors and volunteers to coordinate resources and support.</p>
            </div>
            <div>
              <h2>Explore</h2>
              <ul>{NAV.map(([id, label]) => <li key={id}><a href={`#${id}`}>{label}</a></li>)}</ul>
            </div>
            <div>
              <h2>Account</h2>
              <ul>
                <li><Link to="/login">Login</Link></li>
                <li><Link to="/register">Register</Link></li>
                <li><Link to="/forgot-password">Forgot Password</Link></li>
                <li><Link to="/admin/login">Administrator Login</Link></li>
              </ul>
            </div>
            <div className="lp-footer-contact">
              <h2>Contact</h2>
              {CONTACT_EMAIL
                ? <a href={`mailto:${CONTACT_EMAIL}`}><IconMail />{CONTACT_EMAIL}</a>
                : <p>For platform support, sign in to reach the CareBridge AI team.</p>}
              <Link to="/login" className="lp-footer-support">Go to sign in <IconArrowRight /></Link>
            </div>
          </div>
          <div className="lp-footer-bottom">
            <span>© 2026 CareBridge AI. Connecting Hearts, Fulfilling Needs.</span>
            <span>AI recommends. Administrators decide.</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
