import winston from 'winston';
import path from 'path';
import config from './config.js';

/**
 * Create Winston logger instance
 */
const logger = winston.createLogger({
    level: config.debugMode ? 'debug' : 'info',
    format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.json()
    ),
    transports: [
        new winston.transports.Console({
            format: winston.format.combine(
                winston.format.colorize(),
                winston.format.simple()
            ),
        }),
        new winston.transports.File({
            filename: path.join(config.logsDir, 'app.log'),
        }),
    ],
});

/**
 * Create a task-specific logger
 */
export function createTaskLogger(taskId, component) {
    return logger.child({ taskId, component });
}

export default logger;
