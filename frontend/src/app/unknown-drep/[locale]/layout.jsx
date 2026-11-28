// The proxy serves an unknown DRep from here: nothing above this page streams,
// so its not-found answer keeps the HTTP 404. It shares the locale layout.
export { default, metadata } from '@/app/[locale]/layout';
