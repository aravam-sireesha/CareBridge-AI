
import React from 'react'

const make = (paths) => (props) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    {...props}
  >
    {paths}
  </svg>
)

export const IconHome = make(<><path d="M3 11l9-8 9 8" /><path d="M5 10v10h14V10" /><path d="M10 20v-6h4v6" /></>)

export const IconDashboard = make(<><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>)

export const IconChildren = make(<><circle cx="9" cy="7" r="3" /><circle cx="17" cy="8" r="2.4" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><path d="M14.5 14.5c2.5.2 4.5 2.3 4.5 5" /></>)

export const IconNeeds = make(<><path d="M12 3v6M9 6l3-3 3 3" /><rect x="4" y="11" width="16" height="10" rx="2" /></>)

export const IconDonations = make(<path d="M12 21s-7-4.6-9.5-9A5.5 5.5 0 0112 6.5 5.5 5.5 0 0121.5 12c-2.5 4.4-9.5 9-9.5 9z" />)

export const IconPeople = make(<><circle cx="12" cy="8" r="3.2" /><path d="M5 20c0-3.9 3.1-7 7-7s7 3.1 7 7" /><path d="M19 4l1 1.8L22 6l-1.5 1.4.4 2-1.9-1-1.9 1 .4-2L16 6l2-.2z" /></>)

export const IconAI = make(<><rect x="4" y="8" width="16" height="11" rx="2" /><path d="M12 8V4M9 2h6" /><circle cx="9" cy="13.5" r="1.2" fill="currentColor" /><circle cx="15" cy="13.5" r="1.2" fill="currentColor" /></>)

export const IconAssistant = make(<path d="M21 12a8 8 0 10-3.5 6.6L21 20l-1.2-3.5A7.96 7.96 0 0021 12z" />)

export const IconSettings = make(<><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1" /></>)

export const IconLogout = make(<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" />)

export const IconCheck = make(<path d="M20 6L9 17l-5-5" />)

export const IconX = make(<path d="M18 6L6 18M6 6l12 12" />)

export const IconSend = make(<><path d="M22 2L11 13" /><path d="M22 2l-7 20-4-9-9-4z" /></>)

export const IconMenu = make(<path d="M3 6h18M3 12h18M3 18h18" />)

export const IconSearch = make(<><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></>)

export const IconPlus = make(<path d="M12 5v14M5 12h14" />)

export const IconEye = make(<><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>)

export const IconEyeOff = make(<><path d="M3 3l18 18" /><path d="M10.6 5.1A10 10 0 0112 5c6.4 0 10 7 10 7a17 17 0 01-3.2 4M6.5 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7c1.5 0 2.8-.4 4-.9" /></>)

export const IconRefresh = make(<><path d="M21 12a9 9 0 10-2.6 6.4" /><path d="M21 4v5h-5" /></>)

export const IconCopy = make(<><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 012-2h9" /></>)

export const IconDatabase = make(<><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5" /><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></>)

export const IconLock = make(<><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V8a4 4 0 118 0v3" /></>)

export const IconMail = make(<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></>)

export const IconPhone = make(<path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z" />)

export const IconShield = make(<><path d="M12 3l8 3v6c0 4.5-3.2 8.2-8 9-4.8-.8-8-4.5-8-9V6z" /><path d="M9 12l2 2 4-4" /></>)

export const IconSpark = make(<><path d="M12 3l2 5.5L19.5 10 14 12l-2 5.5L10 12 4.5 10 10 8.5z" /><path d="M19 17l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" /></>)

export const IconBell = make(<><path d="M6 9a6 6 0 1112 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z" /><path d="M10 20a2 2 0 004 0" /></>)

export const IconAlert = make(<><path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18v.01" /></>)

export const IconChart = make(<><path d="M4 20V4" /><path d="M4 20h16" /><path d="M8 16v-4M12 16V8M16 16v-6" /></>)

export const IconBook = make(<><path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z" /><path d="M4 19V5" /></>)

export const IconKey = make(<><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M16 7l3 3" /></>)

export const IconBriefcase = make(<><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a2 2 0 012-2h2a2 2 0 012 2v2M3 13h18" /></>)

export const IconHand = make(<><path d="M8 13V6a1.5 1.5 0 013 0v5M11 11V4.5a1.5 1.5 0 013 0V11M14 11V6a1.5 1.5 0 013 0v7" /><path d="M8 13l-1.7-2.3a1.5 1.5 0 00-2.4 1.8L7.5 18a6 6 0 005 3h1.5a6 6 0 006-6v-2" /></>)

export const IconBuilding = make(<><rect x="5" y="3" width="14" height="18" rx="1.5" /><path d="M9 8h2M13 8h2M9 12h2M13 12h2M10 21v-4h4v4" /></>)

export const IconCalendar = make(<><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>)

export const IconArrowRight = make(<path d="M5 12h14M13 6l6 6-6 6" />)

export const IconMapPin = make(<><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1116 0z" /><circle cx="12" cy="10" r="2.5" /></>)

export const IconHandshake = make(<><path d="M8 12l2.5 2.5a2 2 0 002.8 0L17 11" /><path d="M3 9l4-4 4 1 2-1 4 1 4 4-3 3-2-1-3 3a2 2 0 01-2.8 0L7 12l-2 1z" /><path d="M7 5L4 8M17 6l3 3" /></>)

export const IconHeart = make(<path d="M20.8 8.7c0 5.2-8.8 10.2-8.8 10.2S3.2 13.9 3.2 8.7a4.5 4.5 0 018.8-1.2 4.5 4.5 0 018.8 1.2z" />)

export const IconMoreVertical = make(<><circle cx="12" cy="5" r="1" fill="currentColor" /><circle cx="12" cy="12" r="1" fill="currentColor" /><circle cx="12" cy="19" r="1" fill="currentColor" /></>)

export const IconGlobe = make(<><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18" /></>)

export const IconTrash = make(<><path d="M4 7h16M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13M9 7V4h6v3" /></>)

export const IconEdit = make(<><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></>)

export const IconSun = make(<><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>)

export const IconMoon = make(<path d="M20.5 14.2A8.5 8.5 0 019.8 3.5a8.5 8.5 0 1010.7 10.7z" />)

export const IconUser = make(<><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.1 3.6-7 8-7s8 2.9 8 7" /></>)

export const IconMonitor = make(<><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>)

export const IconDownload = make(<><path d="M12 3v12M7 11l5 5 5-5" /><path d="M4 20h16" /></>)

export const IconUpload = make(<><path d="M12 16V4M7 8l5-5 5 5" /><path d="M4 20h16" /></>)

export const IconChevronLeft = make(<path d="M15 18l-6-6 6-6" />)

export const IconChevronRight = make(<path d="M9 18l6-6-6-6" />)

export const IconFile = make(<><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" /><path d="M14 3v5h5" /></>)

export const IconPdf = make(<><path d="M14 3H7a2 2 0 00-2 2v16h14V8z" /><path d="M14 3v5h5M8 15h1.5a1.5 1.5 0 000-3H8v5M13 17v-5h1a2.5 2.5 0 010 5h-1M18 12h-2v5M16 14.5h1.5" /></>)

export const IconPin = make(<><path d="M12 21s7-5.2 7-11a7 7 0 10-14 0c0 5.8 7 11 7 11z" /><circle cx="12" cy="10" r="2.5" /></>)
