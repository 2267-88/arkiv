-- CreateTable
CREATE TABLE `users` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `username` VARCHAR(50) NOT NULL,
    `passwordHash` VARCHAR(100) NOT NULL,
    `role` ENUM('SUPER_ADMIN', 'SUB_ADMIN') NOT NULL DEFAULT 'SUB_ADMIN',
    `status` ENUM('ACTIVE', 'DISABLED') NOT NULL DEFAULT 'ACTIVE',
    `mustChangePassword` BOOLEAN NOT NULL DEFAULT true,
    `failedAttempts` INTEGER NOT NULL DEFAULT 0,
    `lockedUntil` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `users_username_key`(`username`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sessions` (
    `id` CHAR(36) NOT NULL,
    `userId` INTEGER NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `sessions_userId_idx`(`userId`),
    INDEX `sessions_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `files` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `displayName` VARCHAR(255) NOT NULL,
    `storedName` VARCHAR(64) NOT NULL,
    `ext` VARCHAR(20) NOT NULL,
    `category` ENUM('IMAGE', 'VIDEO', 'PDF', 'OTHER') NOT NULL DEFAULT 'OTHER',
    `mimeType` VARCHAR(127) NOT NULL,
    `size` BIGINT NOT NULL,
    `uploaderId` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `files_storedName_key`(`storedName`),
    INDEX `files_category_idx`(`category`),
    INDEX `files_createdAt_idx`(`createdAt`),
    INDEX `files_displayName_idx`(`displayName`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `upload_tasks` (
    `id` CHAR(36) NOT NULL,
    `fingerprint` VARCHAR(64) NOT NULL,
    `displayName` VARCHAR(255) NOT NULL,
    `size` BIGINT NOT NULL,
    `chunkSize` INTEGER NOT NULL,
    `totalChunks` INTEGER NOT NULL,
    `status` ENUM('UPLOADING', 'COMPLETED', 'CANCELED', 'EXPIRED') NOT NULL DEFAULT 'UPLOADING',
    `uploaderId` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `completedFileId` INTEGER NULL,

    INDEX `upload_tasks_fingerprint_status_idx`(`fingerprint`, `status`),
    INDEX `upload_tasks_status_updatedAt_idx`(`status`, `updatedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `upload_chunks` (
    `taskId` CHAR(36) NOT NULL,
    `index` INTEGER NOT NULL,
    `size` INTEGER NOT NULL,
    `hash` VARCHAR(32) NOT NULL,

    PRIMARY KEY (`taskId`, `index`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `files` ADD CONSTRAINT `files_uploaderId_fkey` FOREIGN KEY (`uploaderId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `upload_tasks` ADD CONSTRAINT `upload_tasks_uploaderId_fkey` FOREIGN KEY (`uploaderId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `upload_tasks` ADD CONSTRAINT `upload_tasks_completedFileId_fkey` FOREIGN KEY (`completedFileId`) REFERENCES `files`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `upload_chunks` ADD CONSTRAINT `upload_chunks_taskId_fkey` FOREIGN KEY (`taskId`) REFERENCES `upload_tasks`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
