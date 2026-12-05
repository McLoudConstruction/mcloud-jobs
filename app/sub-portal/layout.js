// Adding the sub portal to a Home Screen should open the sub portal, not the
// staff dashboard.
export const metadata = {
  title: 'McLoud Sub Portal',
  manifest: '/sub-manifest.json',
};

export default function SubPortalLayout({ children }) {
  return children;
}
