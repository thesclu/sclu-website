import "../help/get-support.css";
import "./templates.css";
import GetSupportHeader from "../../components/GetSupportHeader";
import TemplatePicker from "../../components/TemplatePicker";

export const metadata = {
  title: "License Plate Reader Records Requests — SCLU",
  description:
    "California Public Records Act requests for license plate reader records.",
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
          <h1 className="gs-h1">License Plate Reader Records Requests</h1>
          <div className="gs-intro tp-intro">
            <p>
              Public Records Act requests for a California agency&rsquo;s license plate reader records. Fill in
              the brackets and send it to the agency&rsquo;s records office.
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
