// The still screen shown while a page is signing in or fetching, in place of
// a blank white one. No state and no script, so it is in the first HTML.
export default function LoadingScreen() {
  return (
    <div className="loading-screen" role="status" aria-label="Loading">
      <img src="/loading-logo.png" alt="McLoud Construction" />
    </div>
  );
}
