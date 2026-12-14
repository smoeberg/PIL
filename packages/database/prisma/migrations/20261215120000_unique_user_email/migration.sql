-- E-mail skal være unik, så invitationer kan ramme netop én bruger.
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
