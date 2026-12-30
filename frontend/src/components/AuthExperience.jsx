import React from 'react'
import { Link } from 'react-router-dom'
import Logo from './Logo.jsx'
import { IconBuilding, IconDonations, IconPeople, IconShield } from './icons.jsx'
import './auth.css'

export const AUTH_ROLES = [
  {
    key: 'donor',
    label: 'Donor',
    hint: 'Make an impact',
    icon: IconDonations,
    image: '/images/auth/donor.jpg',
    heading: 'Every helping hand builds a brighter future.',
    quote: "A little kindness can change a child's tomorrow.",
    loginHeading: 'Welcome back, Donor!',
    loginSubtitle: 'Together, we can make a difference.',
    emailPlaceholder: 'donor@example.org'
  },
  {
    key: 'volunteer',
    label: 'Volunteer',
    hint: 'Share your time',
    icon: IconPeople,
    image: '/images/auth/volunteer.jpg',
    heading: 'Your time can change a little life.',
    quote: 'Sometimes, being there is the greatest gift of all.',
    loginHeading: 'Welcome back, Volunteer!',
    loginSubtitle: "Your time can change a child's tomorrow.",
    emailPlaceholder: 'volunteer@example.org'
  },
  {
    key: 'admin',
    label: 'Admin',
    hint: 'Coordinate impact',
    icon: IconShield,
    image: '/images/auth/admin.jpg',
    heading: 'Better decisions. Greater impact.',
    quote: 'Every thoughtful action brings us closer to a better tomorrow.',
    loginHeading: 'Administrator Login',
    loginSubtitle: 'Manage the platform and create meaningful impact.',
    emailPlaceholder: 'admin@carebridge.org'
  },
  {
    key: 'organization',
    label: 'Organization',
    hint: 'Create change',
    icon: IconBuilding,
    image: '/images/auth/organization.jpg',
    heading: 'Stronger organizations. Brighter futures.',
    quote: 'Together, we can turn compassion into meaningful action.',
    loginHeading: 'Welcome back, Organization!',
    loginSubtitle: 'Together, we can support more children.',
    emailPlaceholder: 'you@organization.org'
  }
]

export default function AuthExperience({
  role = 'donor',
  onRoleSelect,
  showRoleCards = true,
  panelClassName = '',
  belowPanel,
  children
}) {
  const scene = AUTH_ROLES.find((item) => item.key === role) || AUTH_ROLES[0]

  const selectRole = (nextRole) => {
    try {
      window.sessionStorage.setItem('cb_auth_role', nextRole)
    } catch {
      // The selected role remains available in component state when storage is disabled.
    }
    onRoleSelect?.(nextRole)
  }

  return (
    <div className="auth-experience">
      <section className="auth-visual" aria-label="CareBridge AI community">
        <div className="auth-scene-images" aria-hidden="true">
          <img
            src="/images/child-portrait.jpg"
            alt=""
            className="auth-primary-photo"
          />
          {AUTH_ROLES.map((item) => (
            <img
              key={item.key}
              src={item.image}
              alt=""
              className={`auth-scene-photo${role === item.key ? ' is-active' : ''}`}
              onError={(event) => { event.currentTarget.style.display = 'none' }}
            />
          ))}
          <div className="auth-photo-shade" />
        </div>

        <div className="auth-visual-content">
          <Link to="/" className="auth-logo" aria-label="CareBridge AI home">
            <Logo size={42} light showTagline />
          </Link>

          <div className="auth-story" key={scene.key}>
            <p className="auth-kicker">CareBridge AI · Together, we care</p>
            <h1>{scene.heading}</h1>
            <p className="auth-quote">“{scene.quote}”</p>
          </div>

          {showRoleCards && (
            <div className="auth-role-picker" role="group" aria-label="Choose your role">
              {AUTH_ROLES.map((item) => {
                const Icon = item.icon
                const selected = role === item.key
                return (
                  <button
                    key={item.key}
                    type="button"
                    className={`auth-role${selected ? ' is-selected' : ''}`}
                    aria-pressed={selected}
                    onClick={() => selectRole(item.key)}
                  >
                    <Icon className="auth-role-icon" />
                    <span className="auth-role-label">{item.label}</span>
                    <span className="auth-role-hint">{item.hint}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </section>

      <main className="auth-side">
        <div className={`auth-frame${panelClassName.includes('auth-panel-wide') ? ' auth-frame-wide' : ''}`}>
          <section className={`auth-panel ${panelClassName}`}>
            {children}
          </section>
          {belowPanel && <div className="auth-below-panel">{belowPanel}</div>}
        </div>
      </main>
    </div>
  )
}
