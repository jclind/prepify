import React, { FC } from 'react'
import LegalDocument from 'src/pages/legal/LegalDocument'
import { contactEmail } from 'src/Components/Footer/footerData'

// Privacy Policy. Boilerplate tailored to how Prepify actually handles data.
// When the site starts or stops sending data to a service, change the list here
// and the date with it.
const Privacy: FC = () => (
  <LegalDocument title='Privacy Policy' effectiveDate='December 30, 2026'>
    <section>
      <p>
        This Privacy Policy explains what information Prepify (&ldquo;we&rdquo;,
        &ldquo;us&rdquo;) collects, how we use it, and the choices you have. By
        using Prepify you agree to the practices described here.
      </p>
    </section>

    <section>
      <h2>Information we collect</h2>
      <ul>
        <li>
          <strong>Account information.</strong> When you sign up we collect your
          email address and, if you use Google sign-in, basic profile details
          provided by Google. Authentication is handled by Firebase
          Authentication.
        </li>
        <li>
          <strong>Profile information.</strong> Optional details you add, such as
          a username, bio, and location.
        </li>
        <li>
          <strong>Content you create.</strong> Recipes, ratings, reviews, and any
          images you upload.
        </li>
        <li>
          <strong>Usage and device data.</strong> Basic analytics about how the
          app is used, collected with Google Analytics, and technical details
          when something goes wrong, such as the error, the page, your browser,
          and your account ID if you&rsquo;re signed in.
        </li>
        <li>
          <strong>Messages you send us.</strong> What you write in the Help form
          or a bug report, and your email address if you give one.
        </li>
      </ul>
    </section>

    <section>
      <h2>How we use your information</h2>
      <ul>
        <li>To create and maintain your account and authenticate you.</li>
        <li>To store and display the recipes, reviews, and images you submit.</li>
        <li>
          To calculate nutrition and price estimates for recipes using
          third-party services.
        </li>
        <li>
          To check the text and images you post for harmful content, using
          automated tools.
        </li>
        <li>To email you about your account or something you posted.</li>
        <li>To operate, secure, and improve the service.</li>
      </ul>
    </section>

    <section>
      <h2>Where your data is stored</h2>
      <p>
        Account and authentication data is managed by Firebase Authentication.
        User profiles, recipes, and reviews/ratings are stored in a MongoDB Atlas
        database. Images you upload are stored in Firebase Storage.
      </p>
    </section>

    <section>
      <h2>Third-party services</h2>
      <p>We rely on the following third-party processors:</p>
      <ul>
        <li>
          <strong>Google</strong>: accounts and sign-in, image storage,
          analytics, and automated checks of the images you upload.
        </li>
        <li>
          <strong>OpenAI</strong>: automated checks of the text you post, such as
          recipes, reviews, usernames, and bios.
        </li>
        <li>
          <strong>Edamam</strong> and <strong>Spoonacular</strong>: nutrition and
          price estimates, made from your recipe&rsquo;s ingredients.
        </li>
        <li>
          <strong>Netlify</strong>, <strong>Railway</strong>, and{' '}
          <strong>MongoDB Atlas</strong>: running the site and its database.
        </li>
        <li>
          <strong>Sentry</strong>: error reports.
        </li>
        <li>
          <strong>Resend</strong> and <strong>Formspree</strong>: the emails we
          send you, and messages from the Help form.
        </li>
      </ul>
      <p>
        Each of these providers processes data under its own privacy policy.
      </p>
    </section>

    <section>
      <h2>Cookies and local storage</h2>
      <p>
        Prepify uses cookies and browser local storage to keep you signed in and
        to remember preferences. Analytics may also set cookies to measure usage.
        You can clear or block cookies in your browser, though some features may
        stop working.
      </p>
    </section>

    <section>
      <h2>Data retention</h2>
      <p>
        We retain your account and content for as long as your account is active.
        If you delete your account, we delete or anonymize your personal data,
        except where we are required to retain it for legal or operational
        reasons. Copies can remain in our database backups after that.
      </p>
    </section>

    <section>
      <h2>Your rights</h2>
      <p>
        You may access, update, or delete your account information at any time
        from your account settings, or by contacting us. Depending on where you
        live, you may have additional rights over your personal data, including
        the right to request a copy or deletion.
      </p>
    </section>

    <section>
      <h2>Children&rsquo;s privacy</h2>
      <p>
        Prepify is not directed at children under 13, and we do not knowingly
        collect personal information from them.
      </p>
    </section>

    <section>
      <h2>Changes to this policy</h2>
      <p>
        We may update this Privacy Policy from time to time. When we do, we will
        revise the &ldquo;Last updated&rdquo; date above. Continued use of
        Prepify after changes take effect constitutes acceptance of the updated
        policy.
      </p>
    </section>

    <section>
      <h2>Contact us</h2>
      <p>
        Questions about this policy? Email us at{' '}
        <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.
      </p>
    </section>
  </LegalDocument>
)

export default Privacy
