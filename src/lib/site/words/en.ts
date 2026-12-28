/**
 * The public site's own words in English. This file names every word
 * the site says by itself; the other languages translate it. Text in
 * braces, such as {title}, is filled in when the page is drawn.
 */
export const en = {
  // Around every page
  skip: "Skip to the content",
  navMain: "Main",
  navLanguage: "Language",
  navFooter: "Footer",
  navSocial: "Social media",
  pageNotFound: "Page not found",
  notFoundText: "The page you were looking for does not exist, or it has moved.",
  goHome: "Go to the home page",

  // Cards and contact details
  learnMore: "Learn more",
  learnMoreAbout: "Learn more about {title}",
  email: "Email",
  phone: "Phone",
  address: "Address",

  // Blog
  blog: "Blog",
  blogCategory: "Blog category",
  blogCategories: "Blog categories",
  allPosts: "All posts",
  noPosts: "No posts yet.",
  noPostsHere: "No posts here yet.",

  // Events
  event: "Event",
  events: "Events",
  when: "When",
  where: "Where",
  fromTo: "{from} to {to}",
  signUp: "Sign up",
  upcoming: "Upcoming",
  pastEvents: "Past events",
  allEvents: "All events",
  noUpcoming: "No upcoming events right now.",
  noUpcomingLong: "No upcoming events right now. Please check back soon.",

  // Programs and testimonials
  program: "Program",
  programs: "Programs",
  noPrograms: "Programs will appear here.",
  noTestimonials: "Testimonials will appear here.",

  // Mailing list
  stayInTouch: "Stay in touch",
  newsIntro: "Get our news and stories by email, a few times a year.",
  yourEmail: "Your email address",
  signingUp: "Signing up…",
  newsNote: "We only use it to send you our news. You can leave the list at any time.",
  onTheList: "Thank you. You are on the list.",
  tooManySignUps: "Too many sign-ups from here just now. Please try again in a few minutes.",

  // Donations
  donate: "Donate",
  donateNow: "Donate now",
  supportOurWork: "Support our work",
  giftSupports: "Your gift supports the work of {name}. Thank you.",
  donationProject: "Donation project",
  giveToProject: "Give to this project",
  projectsToSupport: "Projects you can support",
  raisedOf: "{raised} raised of {goal}",
  progressLabel: "Progress toward the goal",
  finishOnOurPage: "You will finish on our secure payment page.",
  loadingForm: "Loading the donation form…",
  notOpen: "Online donations are not open yet. Please contact us to give.",
  whatSupport: "What should your gift support?",
  whereNeeded: "Where it is needed most",
  howOften: "How often",
  oneTime: "One time",
  monthly: "Monthly",
  amount: "Amount",
  otherAmount: "Or another amount ({symbol})",
  donateByCard: "Donate by card",
  giveMonthlyCard: "Give monthly by card",
  donateWithPayPal: "Donate with PayPal",
  openingPayment: "Opening the payment page…",
  openingPayPal: "Opening PayPal…",
  finishOn: "You will finish on the secure page of {who}. This site never sees your card or account details.",
  stripeOrPayPal: "Stripe or PayPal",
  paypalNotCompleted: "The PayPal donation was not completed, and nothing was charged. Please try again.",
  formProblem: "Something was not right with the form. Please check it and try again.",
  wentWrong: "Something went wrong. Please try again.",
  cannotReach: "The payment service could not be reached. Please check your connection and try again.",
} as const;

export type Words = { [Key in keyof typeof en]: string };
