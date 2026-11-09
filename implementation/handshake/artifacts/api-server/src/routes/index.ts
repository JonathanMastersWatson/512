import { Router, type IRouter } from "express";
import healthRouter from "./health";
import handshakeRouter from "./handshake";

const router: IRouter = Router();

router.use(healthRouter);
router.use(handshakeRouter);

export default router;
