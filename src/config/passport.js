const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const { User, Tenant } = require('../models');
require('dotenv').config();

passport.use(
  new GoogleStrategy(
    {
      clientID: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      callbackURL: process.env.GOOGLE_CALLBACK_URL,
      passReqToCallback: true,
    },
    async (req, accessToken, refreshToken, profile, done) => {
      try {
        const email = profile.emails?.[0]?.value;
        if (!email) return done(null, false, { message: 'No email from Google' });

        // Find existing user by Google ID or email
        let user = await User.findOne({
          where: { google_id: profile.id },
        });

        if (!user) {
          user = await User.findOne({ where: { email } });
          if (user) {
            // Link Google account to existing user
            await user.update({
              google_id: profile.id,
              avatar_url: user.avatar_url || profile.photos?.[0]?.value,
            });
          }
        }

        if (!user) {
          // New Google user — they need a tenant/school assigned by admin
          // Create a "pending" user that admin must activate
          user = await User.create({
            name: profile.displayName,
            email,
            google_id: profile.id,
            avatar_url: profile.photos?.[0]?.value,
            role: 'student',
            is_active: false, // pending admin activation
            is_first_login: true,
            tenant_id: null, // no tenant yet
          });
        }

        return done(null, user);
      } catch (err) {
        return done(err, null);
      }
    }
  )
);

passport.serializeUser((user, done) => done(null, user.id));
passport.deserializeUser(async (id, done) => {
  try {
    const user = await User.findByPk(id);
    done(null, user);
  } catch (err) {
    done(err, null);
  }
});

module.exports = passport;
