import "../help/get-support.css";
import "./templates.css";
import GetSupportHeader from "../../components/GetSupportHeader";
import TemplatePicker from "../../components/TemplatePicker";

export const metadata = {
  title: "ALPR Records Request Templates — SCLU",
  description:
    "Free California Public Records Act request templates for automated license plate reader (ALPR) records. Preview, copy, or download as Word.",
};

const DONATE_URL =
  "https://www.zeffy.com/en-US/donation-form/donate-to-empower-youth-organizing-in-san-diego-2";

export default function RecordsRequestsPage() {
  return (
    <div className="gs-root">
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link
        href="https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@300..900&display=swap"
        rel="stylesheet"
      />

      <GetSupportHeader />

      <div className="gs-main">
        <div className="gs-main-inner">
          <h1 className="gs-h1">ALPR Records Request Templates</h1>
          <div className="gs-intro tp-intro">
            <p>
              Use these templates to ask a California agency for its records on automated license plate
              readers (ALPR) under the California Public Records Act. Pick a template, fill in the bracketed
              parts, and send it to the agency by email, through its online records portal, or by mail.
            </p>
          </div>
          <TemplatePicker />
        </div>
      </div>

      <div className="gs-footer">
        <div className="gs-footer-inner">
          <span>
            © 2026 SCLU, a 501(c)(4) social welfare organization. Contributions are not tax-deductible.
            Tax-deductible gifts support the SCLU Foundation, our 501(c)(3).
          </span>
          <span className="gs-footer-links">
            <span>Campaigns</span>
            <span>Press</span>
            <span>About</span>
            <a href={DONATE_URL} target="_blank" rel="noopener">Donate</a>
            <a href="https://www.instagram.com/sclu.sd/" target="_blank" rel="noopener">Instagram</a>
          </span>
        </div>
      </div>
    </div>
  );
}
