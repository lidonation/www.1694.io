import 'cypress-axe';
import { blake2bHex } from 'blakejs';
import { bech32 } from 'bech32';
import {
  fixtureDRep,
  fixtureStake,
  setThemePreference,
  stubDRepSession,
} from '../../support/accountFixtures';
import { PROFILE_LIMITS } from '../../../src/tests/fixtures/profileLimits';
const paymentAddress = bech32.encode(
  'addr_test',
  bech32.toWords(Uint8Array.from([0x60, ...Array(28).fill(3)])),
);
const capture = Cypress.expose('weblateCapture') === true;
const api = () => Cypress.expose('backendUrl');
const hosting = '/en/dreps/workflow/profile/update/hosting';
function setup(theme = 'light') {
  cy.intercept('GET', `${api()}/**`, []);
  stubDRepSession();
  cy.intercept('GET', `${api()}/misc/stake-addr/*/payment`, [paymentAddress]);
  cy.intercept('GET', `${api()}/misc/address/*/utxos`, [
    {
      tx_hash: 'a'.repeat(64),
      output_index: 0,
      address: paymentAddress,
      amount: [{ unit: 'lovelace', quantity: '10000000' }],
    },
  ]);
  cy.intercept('GET', `${api()}/dreps/epochs/latest/parameters`, {
    min_fee_a: 44,
    min_fee_b: 155381,
    key_deposit: '2000000',
    pool_deposit: '500000000',
    coins_per_utxo_size: '4310',
    max_val_size: 5000,
    max_tx_size: 16384,
  });
  cy.intercept('GET', `${api()}/dreps/metadata/limits`, PROFILE_LIMITS);
  cy.intercept('GET', `${api()}/dreps/*/is-registered`, { registered: true });
  cy.intercept('GET', `${api()}/dreps/*/voter`, {
    drep_id: 1,
    type: 'drep',
    metadata: {
      hash: 'base',
      json_metadata: { body: { givenName: 'Ada', objectives: 'Governance' } },
    },
  });
  cy.visit('/en/dreps/workflow/profile/update/step1', {
    onBeforeLoad(win) {
      win.indexedDB.deleteDatabase('profile-drafts');
      win.localStorage.setItem(
        `account-draft:0:${fixtureStake}:drep_id_claim_data`,
        JSON.stringify(fixtureDRep),
      );
      setThemePreference(win, theme);
    },
  });
  cy.get('#profileName', { timeout: 10000 })
    .should('have.value', 'Ada')
    .clear()
    .type('Ada updated');
  cy.contains('button', 'Save draft').click();
  cy.get('[aria-label="Draft status"]').should('contain.text', 'Saved at');
}
function openHosting() {
  cy.visit(hosting);
  cy.contains('h1', 'Where to host the metadata', { timeout: 10000 }).should(
    'be.visible',
  );
  cy.get('[aria-label="Profile progress"] li')
    .eq(1)
    .should('have.attr', 'aria-current', 'step');
}
function selfHost() {
  cy.contains('label', 'Use my own URL').click();
  cy.contains('button', 'Prepare metadata file').click();
  cy.contains('button', 'Download metadata').should('not.be.disabled');
}
function url(value: string) {
  cy.get('input[type=url]').clear().type(value);
}
describe('Profile hosting with isolated API', () => {
  for (const width of capture
    ? [375, 1280, 1536]
    : [320, 375, 768, 1024, 1280, 1536])
    for (const theme of capture ? ['light'] : ['light', 'dark']) {
      it(`self-host outcomes and exact download at ${width} in ${theme}`, () => {
        cy.viewport(width, 900);
        setup(theme);
        openHosting();
        if (width === 1536)
          cy.contains('button', 'Continue to signing')
            .closest('section')
            .should((el) => {
              const style = getComputedStyle(el[0]);
              expect(
                el[0].clientWidth -
                  parseFloat(style.paddingLeft) -
                  parseFloat(style.paddingRight),
              ).to.be.at.most(720);
            });
        cy.contains('button', 'Continue to signing').should('be.disabled');
        cy.contains('label', 'Use my own URL').click();
        let downloaded: Blob;
        cy.window().then((win) => {
          const make = win.URL.createObjectURL.bind(win.URL);
          cy.stub(win.URL, 'createObjectURL').callsFake((blob: Blob) => {
            downloaded = blob;
            return make(blob);
          });
          cy.stub(win.HTMLAnchorElement.prototype, 'click');
        });
        cy.contains('button', 'Prepare metadata file').click();
        cy.contains('button', 'Download metadata')
          .should('not.be.disabled')
          .click();
        cy.then(async () => {
          const text = await downloaded.text();
          expect(JSON.parse(text).body.givenName).to.equal('Ada updated');
          cy.contains('dt', 'BLAKE2b-256 file hash')
            .next('dd')
            .should('have.text', blake2bHex(text, undefined, 32));
        });
        url('https://public.example/profile.jsonld');
        const outcomes = [
          { valid: false },
          { valid: false, status: 'URL_NOT_FOUND' },
          { valid: false, status: 'URL_NOT_ALLOWED' },
          { valid: true },
        ];
        cy.intercept('POST', `${api()}/dreps/metadata/validate`, (req) =>
          req.reply(outcomes.shift()!),
        ).as('check');
        let errorState = 0;
        for (const message of [
          'File does not match.',
          'The address cannot be reached.',
          'This address or file is not allowed.',
        ]) {
          cy.contains('button', 'Check URL').click();
          cy.wait('@check');
          cy.contains('[role=status]', message).should('be.visible');
          if (capture) cy.weblate(`profile-hosting-error-${errorState++}`);
          cy.contains('button', 'Continue to signing').should('be.disabled');
        }
        cy.contains('button', 'Check URL').click();
        cy.wait('@check');
        cy.contains('button', 'Continue to signing').should('not.be.disabled');
        cy.get('input[type=url]').type('?changed');
        cy.contains('button', 'Continue to signing').should('be.disabled');
        cy.injectAxe();
        cy.checkA11y('main');
        cy.document().should((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        if (capture) cy.weblate('profile-hosting-url-changed');
        else
          cy.screenshot(`profile-hosting-${width}-${theme}`, {
            capture: 'fullPage',
          });
      });
    }
  it('IPFS uploads once and exports the exact metadata anchor for offline signing without sending', () => {
    setup();
    openHosting();
    let uploaded = '';
    let count = 0;
    cy.intercept('POST', `${api()}/dreps/metadata/save`, (req) => {
      count++;
      uploaded = req.body.metadataText;
      req.reply({ content: 'bafyMetadata' });
    }).as('upload');
    cy.contains('button', 'Upload metadata').click();
    cy.wait('@upload');
    cy.contains('[role=status]', 'Ready to sign').should('be.visible');
    cy.contains('dt', 'BLAKE2b-256 file hash')
      .next('dd')
      .then(($hash) =>
        expect($hash.text()).to.equal(blake2bHex(uploaded, undefined, 32)),
      );
    // A successful upload removes the upload action instead of disabling it.
    cy.contains('button', 'Upload metadata').should('not.exist');
    cy.then(() => expect(count).to.equal(1));
    cy.contains('button', 'Continue to signing').click();
    cy.contains('[role=dialog]', 'How do you want to sign?', {
      timeout: 15000,
    }).should('be.visible');
    let transactionFile: Blob;
    let broadcasts = 0;
    cy.intercept('POST', `${api()}/**`, (req) => {
      broadcasts++;
      req.reply({ statusCode: 500, body: {} });
    });
    cy.window().then((win) => {
      const make = win.URL.createObjectURL.bind(win.URL);
      cy.stub(win.URL, 'createObjectURL').callsFake((blob: Blob) => {
        transactionFile = blob;
        return make(blob);
      });
      cy.stub(win.HTMLAnchorElement.prototype, 'click');
    });
    cy.contains('button', 'Sign offline').click();
    cy.contains('[role=dialog]', 'Upload the signed transaction').should(
      'be.visible',
    );
    cy.then(async () => {
      const transaction = JSON.parse(await transactionFile.text());
      expect(transaction.type).to.equal('Unwitnessed Tx ConwayEra');
      expect(transaction.cborHex).to.contain(
        Cypress.Buffer.from('https://ipfs.io/ipfs/bafyMetadata').toString(
          'hex',
        ),
      );
      expect(transaction.cborHex).to.contain('01'.repeat(28));
      expect(transaction.cborHex).to.contain(
        blake2bHex(uploaded, undefined, 32),
      );
      expect(broadcasts).to.equal(0);
    });
    cy.press(Cypress.Keyboard.Keys.ESC);
    cy.get('[role=dialog]').should('not.exist');
    cy.contains('button', 'Continue to signing').should('be.focused');
  });
  it('a check 401 opens session recovery and preserves the scoped URL', () => {
    setup();
    openHosting();
    selfHost();
    url('https://public.example/kept.jsonld');
    cy.intercept('POST', `${api()}/dreps/metadata/validate`, {
      statusCode: 401,
      body: {},
    });
    cy.contains('button', 'Check URL').click();
    cy.contains('Your session has ended').should('be.visible');
    cy.window().then((win) =>
      expect(
        win.sessionStorage.getItem(
          `profile-hosting-url:0:${fixtureStake}:${fixtureDRep}`,
        ),
      ).to.equal('https://public.example/kept.jsonld'),
    );
    cy.contains('The address cannot be reached.').should('not.exist');
  });
  it('new picture failure blocks both choices; metadata retry reuses a successful picture', () => {
    setup();
    cy.get('input[type=file]').selectFile(
      {
        contents: Cypress.Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6tGIAAAAASUVORK5CYII=',
          'base64',
        ),
        fileName: 'me.png',
        mimeType: 'image/png',
      },
      { force: true },
    );
    cy.contains('button', 'Save draft').click();
    cy.get('[aria-label="Draft status"]').should('contain.text', 'Saved at');
    openHosting();
    let images = 0;
    let files = 0;
    cy.intercept('POST', `${api()}/attachments/ipfs/add`, (req) => {
      images++;
      req.reply(
        images === 1
          ? { statusCode: 500, body: {} }
          : { body: { ipfs_hash: 'bafyPicture' } },
      );
    }).as('image');
    cy.intercept('POST', `${api()}/dreps/metadata/save`, (req) => {
      files++;
      if (files === 1) req.reply({ statusCode: 500, body: {} });
      else req.reply({ content: 'bafyMetadata' });
    }).as('file');
    cy.contains('1694.io will upload your new picture').should('be.visible');
    cy.contains('button', 'Upload metadata').click();
    cy.wait('@image');
    cy.contains('[role=status]', 'Your picture could not be uploaded').should(
      'be.visible',
    );
    cy.contains('label', 'Use my own URL').click();
    cy.contains('button', 'Download metadata').should('be.disabled');
    cy.contains('1694.io will upload your new picture').should('be.visible');
    cy.contains('label', 'Host on IPFS').click();
    cy.contains('button', 'Try again').click();
    cy.wait('@image');
    cy.wait('@file');
    cy.contains(
      '[role=status]',
      'The metadata file could not be prepared or uploaded',
    ).should('be.visible');
    cy.contains('button', 'Try again').click();
    cy.wait('@file');
    cy.contains('[role=status]', 'Ready to sign').should('be.visible');
    cy.then(() => {
      expect(images).to.equal(2);
      expect(files).to.equal(2);
    });
  });
});
