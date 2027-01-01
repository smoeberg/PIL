CREATE TABLE "ChildPictureLogin" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "salt" TEXT,
    "passwordHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChildPictureLogin_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ChildPictureLogin_userId_key" ON "ChildPictureLogin"("userId");

ALTER TABLE "ChildPictureLogin" ADD CONSTRAINT "ChildPictureLogin_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
