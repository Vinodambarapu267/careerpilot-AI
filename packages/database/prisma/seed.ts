import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function seed() {
  const boards = [
    {
      source: "indianapi",
      boardKey: "india-all",
      companyName: "IndianAPI (All India)",
      countryCode: "IN",
      careersUrl: "https://indianapi.in/jobs-api",
      enabled: true,
      termsReviewedAt: new Date(),
      termsReviewStatus: "APPROVED",
      rateLimitPolicy: "indianapi_quota",
    },
    {
      source: "greenhouse",
      boardKey: "razorpay",
      companyName: "Razorpay",
      countryCode: "IN",
      careersUrl: "https://boards.greenhouse.io/razorpay",
      enabled: true,
      termsReviewedAt: new Date(),
      termsReviewStatus: "APPROVED",
      rateLimitPolicy: "60_req_per_hour",
    },
    {
      source: "lever",
      boardKey: "postman",
      companyName: "Postman",
      countryCode: "IN",
      careersUrl: "https://jobs.lever.co/postman",
      enabled: true,
      termsReviewedAt: new Date(),
      termsReviewStatus: "APPROVED",
      rateLimitPolicy: "60_req_per_hour",
    },
    {
      source: "ashby",
      boardKey: "linear",
      companyName: "Linear",
      countryCode: "US",
      careersUrl: "https://jobs.ashbyhq.com/linear",
      enabled: true,
      termsReviewedAt: new Date(),
      termsReviewStatus: "APPROVED",
      rateLimitPolicy: "60_req_per_hour",
    },
  ];

  for (const board of boards) {
    await prisma.jobSourceBoard.upsert({
      where: { source_boardKey: { source: board.source, boardKey: board.boardKey } },
      update: {},
      create: board,
    });
  }
}

seed()
  .catch((err) => {
    console.error(JSON.stringify({ level: "error", msg: "Seed failed", error: err.message }));
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
