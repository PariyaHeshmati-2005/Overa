-- Overa — platform treasury wallet + explicit rent settlement (8% fee)
-- 1) User.isPlatform: marks the OVERA PLATFORM account that collects the
--    rental commission; managed exclusively from /admin-wallet.
-- 2) Reservation.rentPaidAt / rentFee: the daily-rate rent is no longer
--    charged at the receipt confirmation; the renter pays it explicitly
--    («پرداخت اجاره») afterwards and Overa keeps an 8% commission.

-- AlterTable
ALTER TABLE "User" ADD COLUMN "isPlatform" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Reservation" ADD COLUMN "rentPaidAt" TIMESTAMP(3);
ALTER TABLE "Reservation" ADD COLUMN "rentFee" INTEGER;
