/**
 * MC Équipe site config.
 */
(function (global) {
  global.MC_SITE_CONFIG = {
    ghl: {},
    // URL du relais serveur des infolettres (api/infolettre.js). Vide = non branché : le formulaire affiche
    // un message d'erreur avec le courriel de repli, jamais un faux succès. Relais hebergé sur le VPS (service mc-infolettre).
    newsletterEndpoint: 'https://leads.devis-expert.ca/mcequipe/api/infolettre',
  };
})(window);
